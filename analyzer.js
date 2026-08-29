/* GitAnatomy - Core Analyzer Logic */

let repoData = {};
let currentTab = 'overview';

async function analyzeRepo() {
    const urlInput = document.getElementById('repo-url').value.trim();
    const token = document.getElementById('gh-token').value.trim();
    if (!urlInput) return;

    const parsed = parseGitHubURL(urlInput);
    if (!parsed) { setProgress(0, 'Invalid GitHub URL'); return; }

    const btn = document.getElementById('fetch-btn');
    btn.disabled = true;
    document.getElementById('fetch-spinner').classList.remove('hidden');
    document.getElementById('fetch-text').textContent = 'Analyzing...';
    document.getElementById('progress-bar').classList.remove('hidden');
    document.getElementById('empty-state').classList.add('hidden');

    const headers = { 'Accept': 'application/vnd.github.v3+json' };
    if (token) headers['Authorization'] = `token ${token}`;
    const api = parsed.apiBase;
    const { owner, repo } = parsed;
    const subpath = parsed.subpath; // Subdirectory scope (empty = whole repo)

    try {
        // Step 1: Repo metadata (retry without token on 401)
        setProgress(10, 'Fetching repo metadata...');
        let repoRes;
        try {
            repoRes = await fetchJSON(`${api}/repos/${owner}/${repo}`, headers);
        } catch (e) {
            if (e.message.includes('401') && token) {
                // Token is invalid/expired — retry without it for public repos
                delete headers['Authorization'];
                setProgress(12, 'Token rejected, retrying without auth...');
                repoRes = await fetchJSON(`${api}/repos/${owner}/${repo}`, headers);
            } else {
                throw e;
            }
        }
        const branch = parsed.branch || repoRes.default_branch;

        repoData = {
            meta: {
                name: repoRes.name, full_name: repoRes.full_name, description: repoRes.description,
                url: repoRes.html_url, default_branch: branch, visibility: repoRes.visibility || (repoRes.private ? 'private' : 'public'),
                stars: repoRes.stargazers_count, forks: repoRes.forks_count, watchers: repoRes.watchers_count,
                open_issues: repoRes.open_issues_count, size: repoRes.size, license: repoRes.license ? repoRes.license.spdx_id : 'None',
                created_at: repoRes.created_at, updated_at: repoRes.updated_at, pushed_at: repoRes.pushed_at,
                language: repoRes.language, topics: repoRes.topics || [], archived: repoRes.archived,
                subpath: subpath || ''
            },
            languages: {}, tree: [], contributors: [], commits: [], dependencies: {}, readme: '', dictionary: [], pullRequests: [], branches: [], tags: [], issues: [], releases: [], forks: []
        };

        // Step 2: Languages
        setProgress(15, 'Fetching languages...');
        try { repoData.languages = await fetchJSON(`${api}/repos/${owner}/${repo}/languages`, headers); } catch(e) {}

        // Step 3: File tree (scoped to subpath if provided)
        setProgress(35, 'Reading file tree...');
        try {
            const treeRes = await fetchJSON(`${api}/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`, headers);
            let fullTree = treeRes.tree || [];
            if (subpath) {
                // Filter to only files/dirs under the subpath and make paths relative
                const prefix = subpath + '/';
                fullTree = fullTree
                    .filter(f => f.path.startsWith(prefix) || f.path === subpath)
                    .map(f => ({ ...f, path: f.path.startsWith(prefix) ? f.path.slice(prefix.length) : f.path }));
            }
            repoData.tree = fullTree;
        } catch(e) { repoData.tree = []; }

        // Steps 4-10: Repo-level data (skip if scoped to a subfolder)
        if (!subpath) {
            // Step 4: Contributors
            setProgress(50, 'Fetching contributors...');
            try { repoData.contributors = await fetchJSON(`${api}/repos/${owner}/${repo}/contributors?per_page=20`, headers); } catch(e) {}

            // Step 5: Recent commits
            setProgress(55, 'Fetching recent commits...');
            try { repoData.commits = await fetchJSON(`${api}/repos/${owner}/${repo}/commits?per_page=30&sha=${branch}`, headers); } catch(e) {}
        } else {
            // Folder-scoped: get commits for this path and derive contributors
            setProgress(50, 'Fetching folder contributors...');
            try {
                const pathCommits = await fetchJSON(`${api}/repos/${owner}/${repo}/commits?per_page=100&sha=${branch}&path=${encodeURIComponent(subpath)}`, headers);
                repoData.commits = pathCommits || [];
                // Aggregate contributors from commits
                const contribMap = {};
                for (const c of repoData.commits) {
                    const login = c.author?.login || c.commit?.author?.name || 'unknown';
                    if (!contribMap[login]) {
                        contribMap[login] = {
                            login: login,
                            avatar_url: c.author?.avatar_url || '',
                            html_url: c.author?.html_url || '',
                            contributions: 0
                        };
                    }
                    contribMap[login].contributions++;
                }
                repoData.contributors = Object.values(contribMap).sort((a, b) => b.contributions - a.contributions);
            } catch(e) { repoData.commits = []; repoData.contributors = []; }
        }

        if (!subpath) {

            // Step 6: Pull Requests (closed + open, last 100)
            setProgress(62, 'Fetching pull requests...');
            try {
                const [prOpen, prClosed] = await Promise.all([
                    fetchJSON(`${api}/repos/${owner}/${repo}/pulls?state=open&per_page=50&sort=created&direction=desc`, headers),
                    fetchJSON(`${api}/repos/${owner}/${repo}/pulls?state=closed&per_page=100&sort=created&direction=desc`, headers)
                ]);
                repoData.pullRequests = [...(prOpen||[]), ...(prClosed||[])];
            } catch(e) { repoData.pullRequests = []; }

            // Step 7: Branches & Tags
            setProgress(66, 'Fetching branches and tags...');
            try { repoData.branches = await fetchJSON(`${api}/repos/${owner}/${repo}/branches?per_page=50`, headers); } catch(e) {}
            try { repoData.tags = await fetchJSON(`${api}/repos/${owner}/${repo}/tags?per_page=30`, headers); } catch(e) {}

            // Step 8: Issues
            setProgress(70, 'Fetching issues...');
            try { repoData.issues = await fetchJSON(`${api}/repos/${owner}/${repo}/issues?state=all&per_page=50&sort=created&direction=desc`, headers); } catch(e) {}

            // Step 9: Releases
            setProgress(72, 'Fetching releases...');
            try { repoData.releases = await fetchJSON(`${api}/repos/${owner}/${repo}/releases?per_page=20`, headers); } catch(e) {}

            // Step 10: Forks (paginated — fetch all)
            setProgress(76, 'Fetching forks...');
            try {
                let forkPage = 1, allForks = [], moreForks = true;
                while (moreForks) {
                    const batch = await fetchJSON(`${api}/repos/${owner}/${repo}/forks?per_page=100&sort=stargazers&page=${forkPage}`, headers);
                    if (batch && batch.length) { allForks = allForks.concat(batch); forkPage++; }
                    if (!batch || batch.length < 100) moreForks = false;
                    setProgress(76, `Fetching forks... (${allForks.length} so far)`);
                }
                repoData.forks = allForks;
            } catch(e) {}
        } // end if (!subpath)

        // Step 11: README (look within subpath first, fallback to repo root)
        setProgress(80, 'Fetching README...');
        try {
            if (subpath) {
                // Try to find README within the subfolder
                const readmeFile = repoData.tree.find(f => f.type === 'blob' && /^readme(\.(md|txt|rst))?$/i.test(f.path));
                if (readmeFile) {
                    const fullPath = `${subpath}/${readmeFile.path}`;
                    const readmeRes = await fetchJSON(`${api}/repos/${owner}/${repo}/contents/${fullPath}?ref=${branch}`, headers);
                    repoData.readme = atob(readmeRes.content.replace(/\n/g, ''));
                }
            } else {
                const readmeRes = await fetchJSON(`${api}/repos/${owner}/${repo}/readme`, headers);
                repoData.readme = atob(readmeRes.content.replace(/\n/g, ''));
            }
        } catch(e) {}

        // Step 11: Dependencies (scoped to subpath)
        setProgress(84, 'Scanning dependencies...');
        await scanDependencies(api, owner, repo, branch, headers, subpath);

        // Step 12: Data Dictionary (schema files, scoped to subpath)
        setProgress(92, 'Extracting data dictionary...');
        await scanDataDictionary(api, owner, repo, branch, headers, subpath);

        // Done
        setProgress(100, 'Analysis complete!');
        setTimeout(() => {
            document.getElementById('progress-bar').classList.add('hidden');
            showResults();
        }, 500);

    } catch (err) {
        let msg = err.message;
        if (msg.includes('401')) msg = 'Authentication failed (401). Your token may be expired or invalid. For public repos, leave the token field empty.';
        else if (msg.includes('403')) msg = 'Rate limited or forbidden (403). Try adding a valid personal access token.';
        else if (msg.includes('404')) msg = 'Repository not found (404). Check the URL, or add a token if it is private.';
        setProgress(0, msg);
    } finally {
        document.getElementById('gh-token').value = '';
        btn.disabled = false;
        document.getElementById('fetch-spinner').classList.add('hidden');
        document.getElementById('fetch-text').textContent = 'Analyze';
    }
}

async function scanDependencies(api, owner, repo, branch, headers, subpath) {
    const depFiles = {
        'package.json': 'npm',
        'requirements.txt': 'pip',
        'Pipfile': 'pipenv',
        'Gemfile': 'bundler',
        'go.mod': 'go',
        'Cargo.toml': 'cargo',
        'build.gradle': 'gradle',
        'pom.xml': 'maven',
        'composer.json': 'composer',
        'pubspec.yaml': 'dart'
    };

    for (const [file, manager] of Object.entries(depFiles)) {
        const found = repoData.tree.find(f => f.path === file || f.path.endsWith('/' + file));
        if (!found) continue;
        try {
            // Reconstruct full path for API call when scoped to subpath
            const fullPath = subpath ? `${subpath}/${found.path}` : found.path;
            const res = await fetchJSON(`${api}/repos/${owner}/${repo}/contents/${fullPath}?ref=${branch}`, headers);
            const content = atob(res.content.replace(/\n/g, ''));
            repoData.dependencies[manager] = parseDeps(manager, content);
        } catch(e) {}
    }
}

function parseDeps(manager, content) {
    const deps = [];
    try {
        if (manager === 'npm') {
            const pkg = JSON.parse(content);
            const all = { ...pkg.dependencies, ...pkg.devDependencies };
            Object.entries(all).forEach(([n, v]) => deps.push({ name: n, version: v, dev: !!(pkg.devDependencies && pkg.devDependencies[n]) }));
        } else if (manager === 'pip') {
            content.split('\n').forEach(line => {
                const m = line.trim().match(/^([a-zA-Z0-9_-]+)\s*([><=!~]+.+)?$/);
                if (m && !m[0].startsWith('#')) deps.push({ name: m[1], version: m[2] || '*' });
            });
        } else if (manager === 'go') {
            content.split('\n').forEach(line => {
                const m = line.trim().match(/^\s*(\S+)\s+(v[\d.]+)/);
                if (m) deps.push({ name: m[1], version: m[2] });
            });
        } else if (manager === 'cargo') {
            const section = content.match(/\[dependencies\]([\s\S]*?)(?:\[|$)/);
            if (section) section[1].split('\n').forEach(line => {
                const m = line.match(/^(\w[\w-]*)\s*=\s*"?([^"\n]+)"?/);
                if (m) deps.push({ name: m[1], version: m[2] });
            });
        } else if (manager === 'composer') {
            const pkg = JSON.parse(content);
            const all = { ...pkg.require, ...(pkg['require-dev'] || {}) };
            Object.entries(all).forEach(([n, v]) => deps.push({ name: n, version: v }));
        }
    } catch(e) {}
    return deps;
}

async function scanDataDictionary(api, owner, repo, branch, headers, subpath) {
    const schemaFiles = repoData.tree.filter(f => f.type === 'blob' && isSchemaFile(f.path)).slice(0, 200);
    if (schemaFiles.length === 0) return;

    // Sort: root-level files first (no "/" in path), then subfolder files
    schemaFiles.sort((a, b) => {
        const aDepth = (a.path.match(/\//g) || []).length;
        const bDepth = (b.path.match(/\//g) || []).length;
        return aDepth - bDepth;
    });

    // Process in batches of 10 for speed
    const batchSize = 10;
    for (let i = 0; i < schemaFiles.length; i += batchSize) {
        const batch = schemaFiles.slice(i, i + batchSize);
        const results = await Promise.allSettled(batch.map(async file => {
            const fullPath = subpath ? `${subpath}/${file.path}` : file.path;
            const res = await fetchJSON(`${api}/repos/${owner}/${repo}/contents/${fullPath}?ref=${branch}`, headers);
            const content = atob(res.content.replace(/\n/g, ''));
            return { file, tables: Parsers.parseFile(file.path, content) };
        }));
        for (const r of results) {
            if (r.status === 'fulfilled' && r.value.tables.length > 0) {
                r.value.tables.forEach(t => { t.source = r.value.file.path; repoData.dictionary.push(t); });
            }
        }
        setProgress(92 + Math.floor((i / schemaFiles.length) * 6), `Extracting data dictionary... (${Math.min(i + batchSize, schemaFiles.length)}/${schemaFiles.length} files)`);
    }

    // Deduplicate
    const seen = {};
    repoData.dictionary = repoData.dictionary.filter(t => { if (seen[t.name]) return false; seen[t.name] = true; return true; });
}

function isSchemaFile(path) {
    const lc = path.toLowerCase();
    const ext = lc.split('.').pop();
    // All SQL files are candidates — parser handles CREATE TABLE + query extraction
    if (['sql', 'ddl', 'prisma'].includes(ext)) return true;
    if (lc.includes('model') && ['py', 'ts', 'js', 'rb'].includes(ext)) return true;
    if (lc.includes('migrat') && ['py', 'ts', 'js', 'rb'].includes(ext)) return true;
    if (lc.includes('schema') && ['json', 'yaml', 'yml', 'ts', 'js', 'prisma'].includes(ext)) return true;
    if (lc.includes('entity') && ['ts', 'js'].includes(ext)) return true;
    return false;
}

function parseGitHubURL(url) {
    // Match: host/owner/repo/tree/branch/optional-subpath
    const match = url.match(/https?:\/\/([^/]+)\/([^/]+)\/([^/]+?)(?:\/tree\/([^/]+?)(?:\/(.+?))?)?(?:\/?)?$/);
    if (!match) {
        // Fallback: simpler pattern without /tree/
        const simple = url.match(/https?:\/\/([^/]+)\/([^/]+)\/([^/]+?)(?:\.git)?$/);
        if (!simple) return null;
        const host = simple[1];
        return { host, owner: simple[2], repo: simple[3].replace(/\.git$/, ''), branch: '', subpath: '', apiBase: host === 'github.com' ? 'https://api.github.com' : `https://${host}/api/v3` };
    }
    const host = match[1];
    const owner = match[2];
    const repo = match[3].replace(/\.git$/, '');
    const branch = match[4] || '';
    const subpath = match[5] || ''; // e.g. "scripts/kh_aggregate_queries/.../Automation_Insights"
    const apiBase = host === 'github.com' ? 'https://api.github.com' : `https://${host}/api/v3`;
    return { host, owner, repo, branch, subpath, apiBase };
}

async function fetchJSON(url, headers) {
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    return res.json();
}

function setProgress(pct, text) {
    document.getElementById('progress-fill').style.width = pct + '%';
    document.getElementById('progress-text').textContent = text;
}

function showResults() {
    document.getElementById('tab-nav').classList.remove('hidden');
    document.getElementById('export-bar').classList.remove('hidden');

    // If scoped to a subpath, hide repo-level tabs that don't apply
    const repoOnlyTabs = ['branches', 'pullrequests', 'issues', 'releases', 'forks'];
    const hasSubpath = !!(repoData.meta && repoData.meta.subpath);
    repoOnlyTabs.forEach(tab => {
        const btn = document.querySelector(`.tab[data-tab="${tab}"]`);
        if (btn) btn.style.display = hasSubpath ? 'none' : '';
    });

    // Hide any tab whose data is empty (applies to both repo-level and subfolder)
    const tabDataChecks = {
        'structure': () => repoData.tree && repoData.tree.length > 0,
        'insights': () => repoData.tree && repoData.tree.filter(f => f.type === 'blob').length > 0,
        'dependencies': () => Object.keys(repoData.dependencies || {}).length > 0,
        'contributors': () => repoData.contributors && repoData.contributors.length > 0,
        'activity': () => repoData.commits && repoData.commits.length > 0,
        'pullrequests': () => repoData.pullRequests && repoData.pullRequests.length > 0,
        'branches': () => (repoData.branches && repoData.branches.length > 0) || (repoData.tags && repoData.tags.length > 0),
        'issues': () => repoData.issues && repoData.issues.length > 0,
        'releases': () => repoData.releases && repoData.releases.length > 0,
        'forks': () => repoData.forks && repoData.forks.length > 0,
        'dictionary': () => repoData.dictionary && repoData.dictionary.length > 0
    };

    Object.entries(tabDataChecks).forEach(([tab, hasData]) => {
        const btn = document.querySelector(`.tab[data-tab="${tab}"]`);
        if (btn && btn.style.display !== 'none') {
            btn.style.display = hasData() ? '' : 'none';
        }
    });

    switchTab('overview');
}

function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
    document.getElementById('tab-content').innerHTML = Renderer[tab] ? Renderer[tab](repoData) : '';
}
