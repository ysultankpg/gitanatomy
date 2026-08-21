/* GitAnatomy - Tab Renderers and Export */

const LANG_COLORS = {
    JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Java: '#b07219',
    Go: '#00ADD8', Rust: '#dea584', Ruby: '#701516', PHP: '#4F5D95', C: '#555555',
    'C++': '#f34b7d', 'C#': '#178600', Swift: '#F05138', Kotlin: '#A97BFF',
    Dart: '#00B4AB', HTML: '#e34c26', CSS: '#563d7c', Shell: '#89e051',
    Scala: '#c22d40', R: '#198CE7', Lua: '#000080', Elixir: '#6e4a7e',
    Haskell: '#5e5086', Vue: '#41b883', SCSS: '#c6538c', Dockerfile: '#384d54'
};

const Renderer = {
    overview(data) {
        const m = data.meta;
        const totalLangBytes = Object.values(data.languages).reduce((s, v) => s + v, 0) || 1;
        const langBar = Object.entries(data.languages).map(([l, b]) =>
            `<div class="lang-segment" style="width:${(b/totalLangBytes*100).toFixed(1)}%;background:${LANG_COLORS[l]||'#666'}"></div>`
        ).join('');
        const langLegend = Object.entries(data.languages).slice(0, 8).map(([l, b]) =>
            `<div class="lang-item"><span class="lang-dot" style="background:${LANG_COLORS[l]||'#666'}"></span>${l} ${(b/totalLangBytes*100).toFixed(1)}%</div>`
        ).join('');

        const fileCount = data.tree.filter(f => f.type === 'blob').length;
        const dirCount = data.tree.filter(f => f.type === 'tree').length;
        const scopeBanner = m.subpath ? `<div style="background:var(--surface-2);border:1px solid var(--primary);border-radius:8px;padding:0.6rem 1rem;margin-bottom:1rem;font-size:0.82rem;display:flex;align-items:center;gap:0.5rem"><span style="font-size:1.1rem">&#128194;</span><strong>Scoped to:</strong> <code style="background:var(--surface-3);padding:0.15rem 0.5rem;border-radius:4px;color:var(--primary)">${esc(m.subpath)}</code><span style="color:var(--text-muted)">— showing only files and data within this folder</span></div>` : '';

        // Determine file extensions for folder-level language breakdown
        const folderLangs = {};
        if (m.subpath) {
            data.tree.filter(f => f.type === 'blob').forEach(f => {
                const ext = f.path.split('.').pop().toLowerCase();
                const langMap = {sql:'SQL',py:'Python',js:'JavaScript',ts:'TypeScript',json:'JSON',yaml:'YAML',yml:'YAML',sh:'Shell',md:'Markdown',csv:'CSV',txt:'Text',html:'HTML',css:'CSS',rb:'Ruby',go:'Go',rs:'Rust',java:'Java'};
                const lang = langMap[ext] || ext.toUpperCase();
                folderLangs[lang] = (folderLangs[lang] || 0) + 1;
            });
        }
        const folderLangEntries = Object.entries(folderLangs).sort((a,b) => b[1]-a[1]);
        const folderLangTotal = folderLangEntries.reduce((s,[,v]) => s+v, 0) || 1;

        const statsGrid = m.subpath ? `
            <div class="stat-grid">
                <div class="stat-box"><div class="stat-val">${fileCount}</div><div class="stat-lbl">Files</div></div>
                <div class="stat-box"><div class="stat-val">${dirCount}</div><div class="stat-lbl">Subdirectories</div></div>
                <div class="stat-box"><div class="stat-val">${folderLangEntries.length}</div><div class="stat-lbl">File Types</div></div>
                <div class="stat-box"><div class="stat-val">${data.dictionary.length}</div><div class="stat-lbl">Schema Tables</div></div>
                <div class="stat-box"><div class="stat-val">${Object.keys(data.dependencies).length}</div><div class="stat-lbl">Dep Files</div></div>
            </div>` : `
            <div class="stat-grid">
                <div class="stat-box"><div class="stat-val">${fmt(m.stars)}</div><div class="stat-lbl">Stars</div></div>
                <div class="stat-box"><div class="stat-val">${fmt(m.forks)}</div><div class="stat-lbl">Forks</div></div>
                <div class="stat-box"><div class="stat-val">${fmt(m.open_issues)}</div><div class="stat-lbl">Issues</div></div>
                <div class="stat-box"><div class="stat-val">${fmt(m.watchers)}</div><div class="stat-lbl">Watchers</div></div>
                <div class="stat-box"><div class="stat-val">${fileCount}</div><div class="stat-lbl">Files</div></div>
                <div class="stat-box"><div class="stat-val">${dirCount}</div><div class="stat-lbl">Directories</div></div>
                <div class="stat-box"><div class="stat-val">${formatSize(m.size)}</div><div class="stat-lbl">Size</div></div>
                <div class="stat-box"><div class="stat-val">${m.license}</div><div class="stat-lbl">License</div></div>
            </div>`;

        const langSection = m.subpath ? (folderLangEntries.length ? `
        <div class="card">
            <div class="card-title">File Types in Folder</div>
            <div class="lang-bar">${folderLangEntries.map(([l, c]) => `<div class="lang-segment" style="width:${(c/folderLangTotal*100).toFixed(1)}%;background:${LANG_COLORS[l]||'#666'}"></div>`).join('')}</div>
            <div class="lang-legend">${folderLangEntries.slice(0,10).map(([l, c]) => `<div class="lang-item"><span class="lang-dot" style="background:${LANG_COLORS[l]||'#666'}"></span>${l} (${c})</div>`).join('')}</div>
        </div>` : '') : `
        <div class="card">
            <div class="card-title">Languages</div>
            <div class="lang-bar">${langBar}</div>
            <div class="lang-legend">${langLegend}</div>
        </div>`;

        return `
        ${scopeBanner}
        <div class="card">
            <div class="card-title">${m.subpath ? esc(m.subpath.split('/').pop()) + ' <span style="font-weight:400;font-size:0.78rem;color:var(--text-muted)">in ' + esc(m.full_name) + '</span>' : esc(m.full_name)} ${m.archived ? '<span class="badge badge-null">ARCHIVED</span>' : ''}</div>
            <p style="color:var(--text-muted);font-size:0.85rem;margin-bottom:1rem">${m.subpath ? 'Folder-level analysis of <code>' + esc(m.subpath) + '</code>' : esc(m.description || 'No description')}</p>
            ${statsGrid}
        </div>
        ${langSection}
        ${m.subpath ? `
        <div class="card">
            <div class="card-title">Folder Details</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;font-size:0.82rem">
                <div><strong>Path:</strong> <code style="background:var(--surface-3);padding:0.1rem 0.4rem;border-radius:4px">${esc(m.subpath)}</code></div>
                <div><strong>Branch:</strong> ${esc(m.default_branch)}</div>
                <div><strong>Repository:</strong> ${esc(m.full_name)}</div>
                <div><strong>Last Repo Push:</strong> ${fmtDate(m.pushed_at)}</div>
                <div><strong>Total Files:</strong> ${fileCount}</div>
                <div><strong>Subdirectories:</strong> ${dirCount}</div>
            </div>
        </div>` : `
        <div class="card">
            <div class="card-title">Details</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;font-size:0.82rem">
                <div><strong>Default Branch:</strong> ${esc(m.default_branch)}</div>
                <div><strong>Visibility:</strong> ${esc(m.visibility)}</div>
                <div><strong>Created:</strong> ${fmtDate(m.created_at)}</div>
                <div><strong>Last Push:</strong> ${fmtDate(m.pushed_at)}</div>
                <div><strong>Primary Language:</strong> ${esc(m.language || 'N/A')}</div>
                <div><strong>Topics:</strong> ${m.topics.length ? m.topics.map(t => `<span style="background:var(--surface-3);padding:0.1rem 0.4rem;border-radius:4px;font-size:0.72rem;margin-right:0.3rem">${esc(t)}</span>`).join('') : 'None'}</div>
            </div>
        </div>`}
        ${!m.subpath ? `<div class="card">
            <div class="card-title">Repository Health Score</div>
            ${(() => { const h = calcHealthScore(data); return `<div style="display:flex;align-items:center;gap:1rem"><div style="font-size:1.8rem;font-weight:800;color:${h.color}">${h.score}/100</div><div><span style="font-weight:600;color:${h.color}">${h.grade}</span><span style="color:var(--text-muted);font-size:0.8rem;margin-left:0.5rem">${h.summary}</span></div></div>`; })()}
        </div>` : `<div class="card">
            <div class="card-title">Folder Health Score</div>
            ${(() => { const h = calcFolderHealth(data); return `<div style="display:flex;align-items:center;gap:1rem"><div style="font-size:1.8rem;font-weight:800;color:${h.color}">${h.score}/100</div><div><span style="font-weight:600;color:${h.color}">${h.grade}</span><span style="color:var(--text-muted);font-size:0.8rem;margin-left:0.5rem">${h.summary}</span></div></div>
            <div style="margin-top:0.75rem">${h.factors.map(f => `<div style="display:flex;align-items:center;gap:0.5rem;font-size:0.78rem;margin:0.3rem 0"><span style="color:${f.ok ? 'var(--success)' : 'var(--danger)'}">${f.ok ? '&#10003;' : '&#10007;'}</span><span>${f.label}</span>${!f.ok && f.fix ? `<span style="color:var(--text-muted);font-size:0.72rem;margin-left:0.5rem">— ${f.fix}</span>` : ''}</div>`).join('')}</div>`; })()}
        </div>`}
        ${data.readme ? `<div class="card"><div class="card-title">README</div><div class="readme-content">${renderMarkdown(data.readme)}</div></div>` : ''}`;
    },

    structure(data) {
        const tree = buildTreeView(data.tree);
        return `<div class="card"><div class="card-title">File Structure (${data.tree.filter(f=>f.type==='blob').length} files, ${data.tree.filter(f=>f.type==='tree').length} directories)</div><div class="tree">${tree}</div></div>`;
    },

    dependencies(data) {
        const managers = Object.keys(data.dependencies);
        if (managers.length === 0) return '<div class="card"><div class="card-title">Dependencies</div><p style="color:var(--text-muted)">No dependency files found (package.json, requirements.txt, go.mod, etc.)</p></div>';
        let html = '';
        managers.forEach(mgr => {
            const deps = data.dependencies[mgr];
            const prod = deps.filter(d => !d.dev);
            const dev = deps.filter(d => d.dev);
            html += `<div class="card"><div class="card-title">${mgr.toUpperCase()} (${deps.length} packages)</div>`;
            if (prod.length) {
                html += `<div class="dep-section-title">Production (${prod.length})</div><div class="dep-grid">${prod.map(d => `<div class="dep-item"><span class="dep-name">${esc(d.name)}</span><span class="dep-ver">${esc(d.version)}</span></div>`).join('')}</div>`;
            }
            if (dev.length) {
                html += `<div class="dep-section-title">Dev (${dev.length})</div><div class="dep-grid">${dev.map(d => `<div class="dep-item"><span class="dep-name">${esc(d.name)}</span><span class="dep-ver">${esc(d.version)}</span></div>`).join('')}</div>`;
            }
            html += '</div>';
        });
        return html;
    },

    contributors(data) {
        if (!data.contributors.length) return '<div class="card"><p style="color:var(--text-muted)">No contributor data available.</p></div>';
        return `<div class="card"><div class="card-title">Top Contributors (${data.contributors.length})</div>
        <div class="contrib-grid">${data.contributors.map(c => `
            <div class="contrib-card">
                <img class="contrib-avatar" src="${c.avatar_url}" alt="${esc(c.login)}">
                <div><div class="contrib-name">${esc(c.login)}</div><div class="contrib-commits">${c.contributions} commits</div></div>
            </div>`).join('')}
        </div></div>`;
    },

    activity(data) {
        if (!data.commits.length) return '<div class="card"><p style="color:var(--text-muted)">No commit data available.</p></div>';
        return `<div class="card"><div class="card-title">Recent Commits (${data.commits.length})</div>
        <div class="commit-list">${data.commits.map(c => `
            <div class="commit-item">
                <span class="commit-hash">${c.sha.substring(0,7)}</span>
                <span class="commit-msg">${esc(c.commit.message.split('\n')[0])}</span>
                <span class="commit-meta">${esc(c.commit.author.name)} - ${fmtDate(c.commit.author.date)}</span>
            </div>`).join('')}
        </div></div>`;
    },

    insights(data) {
        const files = data.tree.filter(f => f.type === 'blob');
        const totalFiles = files.length;
        if (!totalFiles) return '<div class="card"><p style="color:var(--text-muted)">No file data available.</p></div>';

        // File type distribution
        const extCounts = {};
        files.forEach(f => {
            const ext = (f.path.split('.').pop() || 'no-ext').toLowerCase();
            extCounts[ext] = (extCounts[ext] || 0) + 1;
        });
        const sortedExts = Object.entries(extCounts).sort((a, b) => b[1] - a[1]).slice(0, 15);

        // Size distribution
        const sized = files.filter(f => f.size > 0);
        const sizeRanges = { 'Tiny (less than 1KB)': 0, 'Small (1-10KB)': 0, 'Medium (10-50KB)': 0, 'Large (50-100KB)': 0, 'Very Large (100KB+)': 0 };
        sized.forEach(f => {
            if (f.size < 1024) sizeRanges['Tiny (less than 1KB)']++;
            else if (f.size < 10240) sizeRanges['Small (1-10KB)']++;
            else if (f.size < 51200) sizeRanges['Medium (10-50KB)']++;
            else if (f.size < 102400) sizeRanges['Large (50-100KB)']++;
            else sizeRanges['Very Large (100KB+)']++;
        });

        // Test files
        const testFiles = files.filter(f => /test|spec|__test__|_test\./i.test(f.path));
        const docFiles = files.filter(f => /\.md$|\.rst$|\.txt$|docs?\//i.test(f.path));
        const configFiles = files.filter(f => /\.(json|yaml|yml|toml|ini|cfg|env|conf)$/i.test(f.path) || /config|\.rc$/i.test(f.path));
        const ciFiles = files.filter(f => /\.github\/|\.gitlab-ci|Jenkinsfile|\.circleci|\.travis/i.test(f.path));

        // Largest files
        const largest = [...sized].sort((a, b) => b.size - a.size).slice(0, 10);

        // Health score — use folder-level for subpath, repo-level for full repo
        const hasSubpath = !!(data.meta && data.meta.subpath);
        const health = hasSubpath ? calcFolderHealth(data) : calcHealthScore(data);
        const healthTitle = hasSubpath ? 'Folder Health Score' : 'Repository Health Score';

        return `
        <div class="card">
            <div class="card-title">${healthTitle}</div>
            <div style="display:flex;align-items:center;gap:1.5rem;margin:1rem 0">
                <div style="position:relative;width:80px;height:80px">
                    <svg viewBox="0 0 36 36" style="width:80px;height:80px;transform:rotate(-90deg)">
                        <circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--surface-3)" stroke-width="3"/>
                        <circle cx="18" cy="18" r="15.9" fill="none" stroke="${health.color}" stroke-width="3" stroke-dasharray="${health.score},100" stroke-linecap="round"/>
                    </svg>
                    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:1.2rem;font-weight:800">${health.score}</div>
                </div>
                <div>
                    <div style="font-size:1rem;font-weight:700;color:${health.color}">${health.grade}</div>
                    <div style="font-size:0.78rem;color:var(--text-muted);margin-top:0.25rem">${health.summary}</div>
                </div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:0.5rem;margin-top:1rem;font-size:0.78rem">
                ${health.factors.map(f => `<div style="display:flex;align-items:center;gap:0.4rem"><span style="color:${f.ok ? 'var(--success)' : 'var(--text-muted)'}">${f.ok ? '&#10003;' : '&#10007;'}</span>${f.label}</div>`).join('')}
            </div>
            ${health.factors.some(f => !f.ok) ? `<div style="margin-top:1.25rem;border-top:1px solid var(--border);padding-top:1rem">
                <div style="font-size:0.82rem;font-weight:700;margin-bottom:0.6rem;color:var(--warning)">&#128161; Suggestions to Improve</div>
                ${health.factors.filter(f => !f.ok).map(f => `<div style="display:flex;gap:0.5rem;margin:0.4rem 0;font-size:0.78rem;color:var(--text-muted)"><span style="color:var(--warning);min-width:14px">&#8250;</span><span><strong>${f.label}:</strong> ${f.fix}</span></div>`).join('')}
            </div>` : '<div style="margin-top:1rem;font-size:0.82rem;color:var(--success)">&#127881; All health checks passing — great job!</div>'}
        </div>
        <div class="card">
            <div class="card-title">File Composition</div>
            <div class="stat-grid">
                <div class="stat-box"><div class="stat-val">${totalFiles}</div><div class="stat-lbl">Total Files</div></div>
                <div class="stat-box"><div class="stat-val">${testFiles.length}</div><div class="stat-lbl">Test Files</div></div>
                <div class="stat-box"><div class="stat-val">${docFiles.length}</div><div class="stat-lbl">Documentation</div></div>
                <div class="stat-box"><div class="stat-val">${configFiles.length}</div><div class="stat-lbl">Config Files</div></div>
                <div class="stat-box"><div class="stat-val">${ciFiles.length}</div><div class="stat-lbl">CI/CD Files</div></div>
                <div class="stat-box"><div class="stat-val">${totalFiles > 0 ? (testFiles.length / totalFiles * 100).toFixed(1) + '%' : '0%'}</div><div class="stat-lbl">Test Ratio</div></div>
            </div>
        </div>
        <div class="card">
            <div class="card-title">File Types (Top 15)</div>
            ${sortedExts.map(([ext, count]) => {
                const pct = (count / totalFiles * 100).toFixed(1);
                return `<div style="display:flex;align-items:center;gap:0.6rem;margin:0.4rem 0;font-size:0.8rem">
                    <span style="min-width:60px;font-family:monospace;color:var(--primary)">.${ext}</span>
                    <div style="flex:1;height:8px;background:var(--surface-3);border-radius:4px;overflow:hidden"><div style="height:100%;width:${pct}%;background:var(--primary);border-radius:4px"></div></div>
                    <span style="min-width:50px;text-align:right;color:var(--text-muted)">${count} (${pct}%)</span>
                </div>`;
            }).join('')}
        </div>
        <div class="card">
            <div class="card-title">File Size Distribution</div>
            ${Object.entries(sizeRanges).map(([range, count]) => {
                const pct = totalFiles > 0 ? (count / totalFiles * 100).toFixed(1) : 0;
                return `<div style="display:flex;align-items:center;gap:0.6rem;margin:0.4rem 0;font-size:0.8rem">
                    <span style="min-width:160px;color:var(--text-muted)">${range}</span>
                    <div style="flex:1;height:8px;background:var(--surface-3);border-radius:4px;overflow:hidden"><div style="height:100%;width:${pct}%;background:var(--accent);border-radius:4px"></div></div>
                    <span style="min-width:50px;text-align:right;color:var(--text-muted)">${count}</span>
                </div>`;
            }).join('')}
        </div>
        <div class="card">
            <div class="card-title">Largest Files</div>
            <div class="commit-list">${largest.map(f => `
                <div class="commit-item">
                    <span class="commit-hash" style="min-width:70px">${f.size > 1024 ? (f.size/1024).toFixed(1) + 'K' : f.size + 'B'}</span>
                    <span class="commit-msg" style="font-family:monospace;font-size:0.75rem">${esc(f.path)}</span>
                </div>`).join('')}
            </div>
        </div>`;
    },

    branches(data) {
        const branches = data.branches || [];
        const tags = data.tags || [];
        return `
        <div class="card">
            <div class="card-title">Branches (${branches.length})</div>
            ${branches.length ? `<div class="dep-grid">${branches.map(b => `
                <div class="dep-item">
                    <span class="dep-name">${esc(b.name)}</span>
                    ${b.protected ? '<span class="badge badge-pk">Protected</span>' : ''}
                </div>`).join('')}</div>` : '<p style="color:var(--text-muted)">No branches found.</p>'}
        </div>
        <div class="card">
            <div class="card-title">Tags (${tags.length})</div>
            ${tags.length ? `<div class="dep-grid">${tags.map(t => `
                <div class="dep-item">
                    <span class="dep-name">${esc(t.name)}</span>
                    <span class="dep-ver">${t.commit ? t.commit.sha.substring(0,7) : ''}</span>
                </div>`).join('')}</div>` : '<p style="color:var(--text-muted)">No tags found.</p>'}
        </div>`;
    },

    issues(data) {
        const issues = (data.issues || []).filter(i => !i.pull_request); // Exclude PRs from issues
        if (!issues.length) return '<div class="card"><p style="color:var(--text-muted)">No issues found.</p></div>';

        const open = issues.filter(i => i.state === 'open');
        const closed = issues.filter(i => i.state === 'closed');

        // Labels breakdown
        const labelCounts = {};
        issues.forEach(i => (i.labels || []).forEach(l => { labelCounts[l.name] = (labelCounts[l.name] || 0) + 1; }));
        const topLabels = Object.entries(labelCounts).sort((a, b) => b[1] - a[1]).slice(0, 10);

        return `
        <div class="card">
            <div class="card-title">Issues Summary</div>
            <div class="stat-grid">
                <div class="stat-box"><div class="stat-val" style="color:var(--success)">${open.length}</div><div class="stat-lbl">Open</div></div>
                <div class="stat-box"><div class="stat-val" style="color:var(--text-muted)">${closed.length}</div><div class="stat-lbl">Closed</div></div>
                <div class="stat-box"><div class="stat-val">${issues.length}</div><div class="stat-lbl">Total (fetched)</div></div>
            </div>
        </div>
        ${topLabels.length ? `<div class="card"><div class="card-title">Top Labels</div>
            <div style="display:flex;flex-wrap:wrap;gap:0.5rem">${topLabels.map(([name, count]) => `<span style="background:var(--surface-3);padding:0.3rem 0.7rem;border-radius:20px;font-size:0.75rem">${esc(name)} <strong>${count}</strong></span>`).join('')}</div>
        </div>` : ''}
        <div class="card">
            <div class="card-title">Recent Issues</div>
            <div class="commit-list">${issues.slice(0, 25).map(i => `
                <div class="commit-item">
                    <span class="commit-hash">#${i.number}</span>
                    <span class="commit-msg">${i.state === 'open' ? '<span class="badge badge-pk">OPEN</span>' : '<span class="badge badge-null">CLOSED</span>'} ${esc(i.title)}</span>
                    <span class="commit-meta">${esc(i.user?.login || '')} - ${fmtDate(i.created_at)}</span>
                </div>`).join('')}
            </div>
        </div>`;
    },

    releases(data) {
        const releases = data.releases || [];
        if (!releases.length) return '<div class="card"><p style="color:var(--text-muted)">No releases found.</p></div>';
        return `<div class="card">
            <div class="card-title">Releases (${releases.length})</div>
            <div class="commit-list">${releases.map(r => `
                <div class="commit-item" style="flex-direction:column;gap:0.3rem">
                    <div style="display:flex;align-items:center;gap:0.75rem;width:100%">
                        <span class="commit-hash" style="font-weight:700;font-size:0.85rem">${esc(r.tag_name)}</span>
                        <span class="commit-msg" style="font-weight:600">${esc(r.name || r.tag_name)}</span>
                        ${r.prerelease ? '<span class="badge badge-fk">PRE</span>' : ''}
                        ${r.draft ? '<span class="badge badge-null">DRAFT</span>' : ''}
                        <span class="commit-meta">${fmtDate(r.published_at)}</span>
                    </div>
                    ${r.body ? `<div style="font-size:0.75rem;color:var(--text-muted);max-height:60px;overflow:hidden;padding-left:70px">${esc(r.body.substring(0, 200))}${r.body.length > 200 ? '...' : ''}</div>` : ''}
                    ${r.assets && r.assets.length ? `<div style="font-size:0.7rem;color:var(--text-muted);padding-left:70px">${r.assets.length} asset(s) | ${r.assets.reduce((s,a) => s + (a.download_count||0), 0)} total downloads</div>` : ''}
                </div>`).join('')}
            </div>
        </div>`;
    },

    pullrequests(data) {
        const prs = data.pullRequests || [];
        if (!prs.length) return '<div class="card"><p style="color:var(--text-muted)">No pull request data available.</p></div>';

        const open = prs.filter(p => p.state === 'open');
        const closed = prs.filter(p => p.state === 'closed' && !p.merged_at);
        const merged = prs.filter(p => p.merged_at);

        // Avg merge time (hours)
        let avgMergeHrs = 0;
        if (merged.length) {
            const totalMs = merged.reduce((s, p) => s + (new Date(p.merged_at) - new Date(p.created_at)), 0);
            avgMergeHrs = totalMs / merged.length / 3600000;
        }
        const avgMergeStr = avgMergeHrs < 24 ? avgMergeHrs.toFixed(1) + 'h' : (avgMergeHrs / 24).toFixed(1) + 'd';

        // Weekly trend (last 12 weeks)
        const weeklyData = buildWeeklyTrend(prs);
        const monthlyData = buildMonthlyTrend(prs);

        return `
        <div class="card">
            <div class="card-title">Pull Request Summary</div>
            <div class="stat-grid">
                <div class="stat-box"><div class="stat-val" style="color:var(--success)">${open.length}</div><div class="stat-lbl">Open</div></div>
                <div class="stat-box"><div class="stat-val" style="color:var(--accent)">${merged.length}</div><div class="stat-lbl">Merged</div></div>
                <div class="stat-box"><div class="stat-val" style="color:var(--danger)">${closed.length}</div><div class="stat-lbl">Closed (unmerged)</div></div>
                <div class="stat-box"><div class="stat-val">${prs.length}</div><div class="stat-lbl">Total Fetched</div></div>
                <div class="stat-box"><div class="stat-val">${avgMergeStr}</div><div class="stat-lbl">Avg Merge Time</div></div>
            </div>
        </div>
        <div class="card">
            <div class="card-title">Weekly Trend (Last 12 Weeks)</div>
            ${renderBarChart(weeklyData, 'Opened', 'Merged')}
        </div>
        <div class="card">
            <div class="card-title">Monthly Trend (Last 6 Months)</div>
            ${renderBarChart(monthlyData, 'Opened', 'Merged')}
        </div>
        <div class="card">
            <div class="card-title">Recent Pull Requests</div>
            <div class="commit-list">${prs.slice(0, 30).map(p => `
                <div class="commit-item">
                    <span class="commit-hash">#${p.number}</span>
                    <span class="commit-msg">${prStateBadge(p)} ${esc(p.title)}</span>
                    <span class="commit-meta">${esc(p.user?.login || 'unknown')} - ${fmtDate(p.created_at)}</span>
                </div>`).join('')}
            </div>
        </div>`;
    },

    forks(data) {
        const forks = data.forks || [];
        if (!forks.length) return '<div class="card"><p style="color:var(--text-muted)">No forks found for this repository.</p></div>';

        const parent = data.meta;
        // Extract unique owners for the filter dropdown
        const owners = [...new Set(forks.map(f => f.owner?.login || f.full_name.split('/')[0]))].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));

        return `
        <div class="card">
            <div class="card-title">Forks (${forks.length} fetched, ${parent.forks} total)</div>
            <p style="color:var(--text-muted);font-size:0.8rem;margin-bottom:1rem">Sorted by stars. Comparison shows what each fork has done differently from the parent.</p>
            <div style="display:flex;gap:0.75rem;align-items:center;margin-top:0.75rem;flex-wrap:wrap">
                <input type="text" id="fork-user-filter" placeholder="Filter by username..." oninput="filterForks()" style="padding:0.5rem 0.75rem;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;color:var(--text);font-size:0.82rem;width:220px">
                <select id="fork-user-select" onchange="document.getElementById('fork-user-filter').value=this.value;filterForks()" style="padding:0.5rem 0.75rem;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;color:var(--text);font-size:0.82rem">
                    <option value="">All users (${owners.length})</option>
                    ${owners.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}
                </select>
                <span id="fork-count-label" style="font-size:0.75rem;color:var(--text-muted)">Showing ${forks.length} fork(s)</span>
            </div>
        </div>
        <div id="forks-list">
        ${forks.map(f => {
            const insights = [];
            // Compare against parent
            if (f.stargazers_count > 0) insights.push({icon: '&#11088;', text: `${f.stargazers_count} stars — community interest in this fork`});
            if (f.open_issues_count > parent.open_issues) insights.push({icon: '&#128196;', text: `More open issues (${f.open_issues_count} vs parent ${parent.open_issues}) — may have active feature requests`});
            if (f.size > parent.size * 1.2) insights.push({icon: '&#128200;', text: `Larger codebase (${formatSize(f.size)} vs ${formatSize(parent.size)}) — added significant content`});
            else if (f.size < parent.size * 0.8) insights.push({icon: '&#9986;', text: `Smaller (${formatSize(f.size)} vs ${formatSize(parent.size)}) — stripped/simplified code`});
            if (f.language && f.language !== parent.language) insights.push({icon: '&#128300;', text: `Different primary language: ${f.language} (parent: ${parent.language})`});
            const daysSincePush = Math.floor((Date.now() - new Date(f.pushed_at)) / 86400000);
            if (daysSincePush < 30) insights.push({icon: '&#9889;', text: `Active — last push ${daysSincePush} day(s) ago`});
            else if (daysSincePush > 365) insights.push({icon: '&#128564;', text: `Dormant — no push in ${Math.floor(daysSincePush/30)} months`});
            if (f.description && f.description !== parent.description) insights.push({icon: '&#128172;', text: `Custom description: "${f.description.substring(0, 100)}"`});
            if (f.has_wiki && !f.fork) insights.push({icon: '&#128214;', text: 'Has wiki enabled'});

            // Suggestions for the fork
            const suggestions = [];
            if (daysSincePush > 180) suggestions.push('Consider syncing with upstream to get latest fixes and features.');
            if (f.stargazers_count === 0 && daysSincePush < 90) suggestions.push('Add a clear README explaining what this fork changes to attract contributors.');
            if (f.open_issues_count === 0 && f.stargazers_count > 0) suggestions.push('Enable Issues to collect feedback from users of this fork.');
            if (f.size > parent.size * 1.5) suggestions.push('Large size increase — consider splitting added functionality into a separate module or repo.');
            if (!f.description || f.description === parent.description) suggestions.push('Add a unique description explaining how this fork differs from the parent.');

            const forkOwner = f.owner?.login || f.full_name.split('/')[0];
            return `<div class="card fork-card" data-owner="${esc(forkOwner)}" style="padding:1rem">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.6rem">
                    <div>
                        <div style="font-weight:700;font-size:0.9rem">${esc(f.full_name)}</div>
                        <div style="font-size:0.75rem;color:var(--text-muted)">${f.private ? 'Private' : 'Public'} | ${esc(f.language || 'N/A')} | ${formatSize(f.size)} | Last push: ${fmtDate(f.pushed_at)}</div>
                    </div>
                    <div style="display:flex;gap:0.6rem;font-size:0.75rem;color:var(--text-muted)">
                        <span>&#11088; ${f.stargazers_count}</span>
                        <span>&#128374; ${f.forks_count}</span>
                        <span>&#128196; ${f.open_issues_count}</span>
                    </div>
                </div>
                ${insights.length ? `<div style="margin:0.5rem 0;padding:0.6rem;background:var(--surface-2);border-radius:8px">
                    <div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);margin-bottom:0.4rem;text-transform:uppercase">Observations</div>
                    ${insights.map(i => `<div style="font-size:0.78rem;margin:0.25rem 0;display:flex;gap:0.4rem"><span>${i.icon}</span>${i.text}</div>`).join('')}
                </div>` : ''}
                ${suggestions.length ? `<div style="margin-top:0.5rem;padding:0.6rem;background:rgba(251,191,36,0.06);border:1px solid rgba(251,191,36,0.2);border-radius:8px">
                    <div style="font-size:0.72rem;font-weight:600;color:var(--warning);margin-bottom:0.4rem;text-transform:uppercase">Suggestions</div>
                    ${suggestions.map(s => `<div style="font-size:0.78rem;margin:0.25rem 0;color:var(--text-muted)">&#8250; ${s}</div>`).join('')}
                </div>` : ''}
            </div>`;
        }).join('')}
        </div>`;
    },

    dictionary(data) {
        if (!data.dictionary.length) return '<div class="card"><p style="color:var(--text-muted)">No schema files found. The Data Dictionary auto-extracts from CREATE TABLE, CTEs, SELECT queries, and ORM model files.</p></div>';

        const totalCols = data.dictionary.reduce((s, t) => s + t.columns.length, 0);
        const totalPK = data.dictionary.reduce((s, t) => s + t.columns.filter(c => c.pk).length, 0);
        const totalFK = data.dictionary.reduce((s, t) => s + t.columns.filter(c => c.fk).length, 0);
        const sources = [...new Set(data.dictionary.map(t => t.source))];

        return `
        <!-- Data Dictionary Header -->
        <div class="card" style="padding:1rem">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem">
                <div>
                    <div class="card-title" style="margin-bottom:0.25rem">Data Dictionary</div>
                    <div style="font-size:0.78rem;color:var(--text-muted)">${data.dictionary.length} tables &bull; ${totalCols} columns &bull; ${totalPK} primary keys &bull; ${totalFK} foreign keys &bull; ${sources.length} source files</div>
                    <div style="font-size:0.7rem;color:var(--warning);margin-top:0.3rem">&#9888; Data types are inferred from SQL expressions and column naming conventions. They may not reflect actual database types.</div>
                </div>
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap">
                    <button class="btn btn-accent btn-sm" onclick="dictExportJSON()">Export JSON</button>
                    <button class="btn btn-accent btn-sm" onclick="dictExportMD()">Export MD</button>
                    <button class="btn btn-accent btn-sm" onclick="dictExportCSV()">Export CSV</button>
                    <button class="btn btn-accent btn-sm" onclick="dictExportSQL()">Export DDL</button>
                    <button class="btn btn-secondary btn-sm" onclick="dictAddTable()">+ Add Table</button>
                </div>
            </div>
        </div>

        <!-- Search and Filter -->
        <div class="card" style="padding:0.75rem">
            <div style="display:flex;gap:0.75rem;align-items:center;flex-wrap:wrap">
                <input type="text" id="dict-search" placeholder="Search tables or columns..." oninput="dictFilter()" style="flex:1;min-width:200px;padding:0.5rem 0.75rem;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;color:var(--text);font-size:0.82rem">
                <select id="dict-source-filter" onchange="dictFilter()" style="padding:0.5rem 0.75rem;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;color:var(--text);font-size:0.82rem">
                    <option value="">All sources (${sources.length})</option>
                    ${sources.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}
                </select>
                <select id="dict-type-filter" onchange="dictFilter()" style="padding:0.5rem 0.75rem;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;color:var(--text);font-size:0.82rem">
                    <option value="">All types</option>
                    <option value="pk">Has Primary Key</option>
                    <option value="fk">Has Foreign Key</option>
                    <option value="nullable">Has Nullable</option>
                    <option value="indexed">Has Indexed</option>
                </select>
                <span id="dict-filter-count" style="font-size:0.75rem;color:var(--text-muted)">Showing ${data.dictionary.length} table(s)</span>
            </div>
        </div>

        <!-- Table Cards -->
        <div id="dict-tables">
        ${data.dictionary.map((t, ti) => {
            const rows = t.columns.map((c, ci) => {
                const badges = [];
                if (c.pk) badges.push('<span class="badge badge-pk">PK</span>');
                if (c.fk) badges.push('<span class="badge badge-fk">FK</span>');
                if (c.unique) badges.push('<span class="badge badge-uq">UQ</span>');
                if (c.indexed) badges.push('<span class="badge badge-idx">IDX</span>');
                if (c.nullable) badges.push('<span class="badge badge-null">NULL</span>');
                if (c.autoIncrement) badges.push('<span class="badge" style="background:rgba(52,211,153,0.1);color:var(--success)">AUTO</span>');
                const typeStr = c.length ? `${c.type}(${c.length})` : c.type;
                return `<tr data-table="${ti}" data-col="${ci}">
                    <td><strong>${esc(c.name)}</strong></td>
                    <td><span class="type-pill">${esc(typeStr)}</span></td>
                    <td>${badges.join('')}</td>
                    <td style="font-size:0.72rem;color:var(--text-muted)">${esc(c.defaultVal || '-')}</td>
                    <td style="font-size:0.72rem">${c.fk ? `<span style="color:var(--warning)">${esc(c.fk)}</span>` : '-'}</td>
                    <td style="font-size:0.72rem;color:var(--text-muted);max-width:150px;overflow:hidden;text-overflow:ellipsis">${esc(c.description || '-')}</td>
                    <td style="font-size:0.72rem;color:var(--text-muted)">${esc(c.examples || '-')}</td>
                    <td>
                        <button class="btn btn-ghost btn-sm" onclick="dictEditCol(${ti},${ci})" title="Edit">&#9998;</button>
                        <button class="btn btn-ghost btn-sm" onclick="dictDeleteCol(${ti},${ci})" title="Delete" style="color:var(--danger)">&#10005;</button>
                    </td>
                </tr>`;
            }).join('');

            return `<div class="dict-table dict-table-card" data-table-idx="${ti}" data-source="${esc(t.source || '')}" data-name="${esc(t.name.toLowerCase())}">
                <div class="dict-header" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem">
                    <div style="display:flex;align-items:center;gap:0.75rem">
                        <span class="dict-name">${esc(t.name)}</span>
                        <span style="font-size:0.7rem;color:var(--text-muted)">${t.columns.length} col(s)</span>
                        ${t.description ? `<span style="font-size:0.7rem;color:var(--text-muted);font-style:italic">${esc(t.description)}</span>` : ''}
                    </div>
                    <div style="display:flex;gap:0.4rem;align-items:center">
                        <span class="dict-source">${esc(t.source || '')}</span>
                        <button class="btn btn-ghost btn-sm" onclick="dictAddCol(${ti})" title="Add column">+ Col</button>
                        <button class="btn btn-ghost btn-sm" onclick="dictEditTable(${ti})" title="Edit table">&#9998;</button>
                        <button class="btn btn-ghost btn-sm" onclick="dictDeleteTable(${ti})" title="Delete table" style="color:var(--danger)">&#128465;</button>
                    </div>
                </div>
                ${t.columns.length ? `<table class="col-table">
                    <thead><tr><th>Column</th><th>Type</th><th>Constraints</th><th>Default</th><th>FK Reference</th><th>Description</th><th>Examples</th><th>Actions</th></tr></thead>
                    <tbody>${rows}</tbody>
                </table>` : '<p style="padding:0.75rem;color:var(--text-muted);font-size:0.8rem">No columns parsed. Click "+ Col" to add manually.</p>'}
            </div>`;
        }).join('')}
        </div>`;
    }
};

// --- Helpers ---
function calcHealthScore(data) {
    const factors = [];
    const files = data.tree.filter(f => f.type === 'blob');
    const hasReadme = !!data.readme;
    const hasLicense = data.meta.license && data.meta.license !== 'None';
    const hasTests = files.some(f => /test|spec/i.test(f.path));
    const hasCI = files.some(f => /\.github\/workflows|\.gitlab-ci|Jenkinsfile|\.circleci/i.test(f.path));
    const hasDocs = files.some(f => /docs?\//i.test(f.path) || /\.md$/i.test(f.path));
    const hasContribGuide = files.some(f => /contributing/i.test(f.path));
    const hasDeps = Object.keys(data.dependencies).length > 0;
    const recentCommit = data.commits.length > 0 && (Date.now() - new Date(data.commits[0].commit.author.date)) < 90 * 86400000;
    const hasReleases = (data.releases || []).length > 0;
    const hasBranches = (data.branches || []).length > 1;
    const hasDescription = !!data.meta.description;

    factors.push({ label: 'README', ok: hasReadme, fix: 'Add a README.md with project overview, setup instructions, and usage examples.' });
    factors.push({ label: 'License', ok: hasLicense, fix: 'Add a LICENSE file (MIT, Apache 2.0, etc.) to clarify usage rights for contributors.' });
    factors.push({ label: 'Description', ok: hasDescription, fix: 'Add a short description in repo Settings — helps discoverability and context.' });
    factors.push({ label: 'Tests', ok: hasTests, fix: 'Add a tests/ or __tests__/ directory with unit or integration tests for core modules.' });
    factors.push({ label: 'CI/CD', ok: hasCI, fix: 'Add a .github/workflows/ci.yml (or equivalent) to run tests and linting on every push/PR.' });
    factors.push({ label: 'Documentation', ok: hasDocs, fix: 'Create a docs/ folder or add .md files explaining architecture, API, or setup guides.' });
    factors.push({ label: 'Contributing guide', ok: hasContribGuide, fix: 'Add CONTRIBUTING.md with branching strategy, code style, and PR process for new contributors.' });
    factors.push({ label: 'Dependencies declared', ok: hasDeps, fix: 'Add a package.json, requirements.txt, or equivalent so others can install deps easily.' });
    factors.push({ label: 'Recent activity (90d)', ok: recentCommit, fix: 'Commit or merge at least once every 90 days to signal the project is actively maintained.' });
    factors.push({ label: 'Releases', ok: hasReleases, fix: 'Create a tagged release (v1.0.0) so users can pin to stable versions.' });
    factors.push({ label: 'Multiple branches', ok: hasBranches, fix: 'Use feature branches (dev, feature/*, release/*) for better collaboration and code review.' });

    const score = Math.round(factors.filter(f => f.ok).length / factors.length * 100);
    let grade, color;
    if (score >= 85) { grade = 'Excellent'; color = 'var(--success)'; }
    else if (score >= 65) { grade = 'Good'; color = 'var(--primary)'; }
    else if (score >= 45) { grade = 'Fair'; color = 'var(--warning)'; }
    else { grade = 'Needs Work'; color = 'var(--danger)'; }

    const summary = `${factors.filter(f => f.ok).length} of ${factors.length} health indicators met`;
    return { score, grade, color, summary, factors };
}

function calcFolderHealth(data) {
    const factors = [];
    const files = data.tree.filter(f => f.type === 'blob');
    const hasReadme = !!data.readme;
    const hasTests = files.some(f => /test|spec/i.test(f.path));
    const hasDocs = files.some(f => /docs?\//i.test(f.path) || /readme/i.test(f.path));
    const hasSchema = data.dictionary && data.dictionary.length > 0;
    const hasContribGuide = files.some(f => /contributing/i.test(f.path));
    const hasChangelog = files.some(f => /changelog|changes|release.?notes/i.test(f.path));
    const recentCommit = data.commits && data.commits.length > 0 && (Date.now() - new Date(data.commits[0].commit.author.date)) < 90 * 86400000;
    const multipleContributors = data.contributors && data.contributors.length > 1;
    const hasSubfolders = data.tree.filter(f => f.type === 'tree').length > 0;
    const fileCount = files.length;
    const noHugeFiles = !files.some(f => f.size && f.size > 1000000); // no files > 1MB

    factors.push({ label: 'README in folder', ok: hasReadme, fix: 'Add a README.md explaining what this folder contains, how to use the scripts, and any prerequisites.' });
    factors.push({ label: 'Tests present', ok: hasTests, fix: 'Add test files to validate the logic in this folder.' });
    factors.push({ label: 'Documentation', ok: hasDocs, fix: 'Add documentation (.md files) describing the folder purpose and file relationships.' });
    factors.push({ label: 'Contributing guide', ok: hasContribGuide, fix: 'Add a CONTRIBUTING.md with coding standards and PR process for this folder.' });
    factors.push({ label: 'Changelog / Release notes', ok: hasChangelog, fix: 'Add a CHANGELOG.md to track changes and versions.' });
    factors.push({ label: 'Schema/Dictionary extracted', ok: hasSchema, fix: 'Ensure SQL files have clear column aliases or add CREATE TABLE definitions.' });
    factors.push({ label: 'Recent activity (90d)', ok: recentCommit, fix: 'This folder has not been updated in 90+ days — review if it is still current.' });
    factors.push({ label: 'Multiple contributors', ok: multipleContributors, fix: 'Only one person has committed here — consider code review or shared ownership.' });
    factors.push({ label: 'Organized (has subfolders)', ok: hasSubfolders, fix: 'Consider organizing files into subdirectories if this folder grows large.' });
    factors.push({ label: 'No oversized files', ok: noHugeFiles, fix: 'Some files exceed 1MB — consider compression, external storage, or splitting.' });
    factors.push({ label: 'Reasonable file count', ok: fileCount <= 50, fix: `${fileCount} files in one folder — consider splitting into logical sub-modules.` });

    const score = Math.round(factors.filter(f => f.ok).length / factors.length * 100);
    let grade, color;
    if (score >= 85) { grade = 'Excellent'; color = 'var(--success)'; }
    else if (score >= 65) { grade = 'Good'; color = 'var(--primary)'; }
    else if (score >= 45) { grade = 'Fair'; color = 'var(--warning)'; }
    else { grade = 'Needs Work'; color = 'var(--danger)'; }

    const summary = `${factors.filter(f => f.ok).length} of ${factors.length} folder health indicators met`;
    return { score, grade, color, summary, factors };
}

// Filter forks by username (text input or dropdown)
function filterForks() {
    const query = (document.getElementById('fork-user-filter').value || '').toLowerCase().trim();
    const cards = document.querySelectorAll('#forks-list .fork-card');
    let visible = 0;
    cards.forEach(card => {
        const owner = (card.dataset.owner || '').toLowerCase();
        const show = !query || owner.includes(query);
        card.style.display = show ? '' : 'none';
        if (show) visible++;
    });
    document.getElementById('fork-count-label').textContent = `Showing ${visible} fork(s)`;
}

function esc(s) { if (!s) return ''; const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
function fmt(n) { if (n >= 1000000) return (n/1000000).toFixed(1)+'M'; if (n >= 1000) return (n/1000).toFixed(1)+'K'; return String(n); }
function formatSize(kb) { if (kb >= 1024*1024) return (kb/1024/1024).toFixed(1)+' GB'; if (kb >= 1024) return (kb/1024).toFixed(1)+' MB'; return kb + ' KB'; }
function fmtDate(s) { if (!s) return '-'; const d = new Date(s); return d.toLocaleDateString('en-US', { year:'numeric', month:'short', day:'numeric' }); }

function renderMarkdown(md) {
    // Minimal markdown rendering
    return md
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/^### (.+)$/gm, '<h3>$1</h3>')
        .replace(/^## (.+)$/gm, '<h2>$1</h2>')
        .replace(/^# (.+)$/gm, '<h1>$1</h1>')
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br>');
}

function buildTreeView(tree) {
    // Show first 200 items max
    const items = tree.slice(0, 200);
    return items.map(f => {
        const depth = f.path.split('/').length - 1;
        const name = f.path.split('/').pop();
        const indent = '&nbsp;&nbsp;'.repeat(depth);
        const icon = f.type === 'tree' ? '&#128193;' : '&#128196;';
        const cls = f.type === 'tree' ? 'tree-dir' : 'tree-file';
        const size = f.size ? `<span class="tree-size">${f.size > 1024 ? (f.size/1024).toFixed(1)+'K' : f.size+'B'}</span>` : '';
        return `<div class="tree-item"><span class="tree-indent">${indent}</span><span class="tree-icon">${icon}</span><span class="${cls}">${esc(name)}</span>${size}</div>`;
    }).join('') + (tree.length > 200 ? `<div class="tree-item" style="color:var(--text-muted);font-style:italic">...and ${tree.length - 200} more files</div>` : '');
}

// --- PR Trend Helpers ---
function buildWeeklyTrend(prs) {
    const weeks = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
        const start = new Date(now); start.setDate(now.getDate() - (i + 1) * 7);
        const end = new Date(now); end.setDate(now.getDate() - i * 7);
        const label = `W${12 - i}`;
        const opened = prs.filter(p => { const d = new Date(p.created_at); return d >= start && d < end; }).length;
        const merged = prs.filter(p => p.merged_at && new Date(p.merged_at) >= start && new Date(p.merged_at) < end).length;
        weeks.push({ label, opened, merged });
    }
    return weeks;
}

function buildMonthlyTrend(prs) {
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        const label = d.toLocaleString('en', { month: 'short' });
        const opened = prs.filter(p => { const pd = new Date(p.created_at); return pd >= d && pd < end; }).length;
        const merged = prs.filter(p => p.merged_at && new Date(p.merged_at) >= d && new Date(p.merged_at) < end).length;
        months.push({ label, opened, merged });
    }
    return months;
}

function renderBarChart(data, series1Name, series2Name) {
    const maxVal = Math.max(...data.map(d => Math.max(d.opened, d.merged)), 1);
    const barWidth = Math.floor(100 / data.length);
    let html = `<div style="display:flex;align-items:flex-end;gap:2px;height:140px;padding:0.5rem 0;border-bottom:1px solid var(--border)">`;
    data.forEach(d => {
        const h1 = Math.max((d.opened / maxVal) * 120, 2);
        const h2 = Math.max((d.merged / maxVal) * 120, 2);
        html += `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:1px;justify-content:flex-end">
            <div style="display:flex;gap:2px;align-items:flex-end;height:120px">
                <div style="width:${Math.max(barWidth/3,8)}px;height:${h1}px;background:var(--primary);border-radius:3px 3px 0 0;opacity:0.8" title="${series1Name}: ${d.opened}"></div>
                <div style="width:${Math.max(barWidth/3,8)}px;height:${h2}px;background:var(--accent);border-radius:3px 3px 0 0;opacity:0.8" title="${series2Name}: ${d.merged}"></div>
            </div>
        </div>`;
    });
    html += `</div>`;
    // X-axis labels
    html += `<div style="display:flex;gap:2px;margin-top:0.4rem">`;
    data.forEach(d => { html += `<div style="flex:1;text-align:center;font-size:0.65rem;color:var(--text-muted)">${d.label}</div>`; });
    html += `</div>`;
    // Legend
    html += `<div style="display:flex;gap:1rem;margin-top:0.75rem;font-size:0.72rem;color:var(--text-muted)">
        <span><span style="display:inline-block;width:10px;height:10px;background:var(--primary);border-radius:2px;margin-right:4px"></span>${series1Name}</span>
        <span><span style="display:inline-block;width:10px;height:10px;background:var(--accent);border-radius:2px;margin-right:4px"></span>${series2Name}</span>
    </div>`;
    return html;
}

function prStateBadge(p) {
    if (p.merged_at) return '<span class="badge badge-uq">MERGED</span>';
    if (p.state === 'open') return '<span class="badge badge-pk">OPEN</span>';
    return '<span class="badge badge-null">CLOSED</span>';
}

// --- Exports ---
function exportFullJSON() {
    const blob = new Blob([JSON.stringify(repoData, null, 2)], { type: 'application/json' });
    download(`${repoData.meta.name}_analysis.json`, blob);
}

function exportMarkdown() {
    const m = repoData.meta;
    let md = `# Repository Analysis: ${m.full_name}\n\n`;
    md += `> ${m.description || 'No description'}\n\n`;
    md += `## Overview\n\n`;
    md += `| Metric | Value |\n|--------|-------|\n`;
    md += `| Stars | ${m.stars} |\n| Forks | ${m.forks} |\n| Issues | ${m.open_issues} |\n`;
    md += `| Language | ${m.language} |\n| License | ${m.license} |\n| Size | ${formatSize(m.size)} |\n`;
    md += `| Created | ${fmtDate(m.created_at)} |\n| Last Push | ${fmtDate(m.pushed_at)} |\n\n`;

    // Languages
    const totalBytes = Object.values(repoData.languages).reduce((s,v)=>s+v,0)||1;
    md += `## Languages\n\n`;
    Object.entries(repoData.languages).forEach(([l,b]) => { md += `- ${l}: ${(b/totalBytes*100).toFixed(1)}%\n`; });
    md += '\n';

    // Dependencies
    if (Object.keys(repoData.dependencies).length) {
        md += `## Dependencies\n\n`;
        Object.entries(repoData.dependencies).forEach(([mgr, deps]) => {
            md += `### ${mgr} (${deps.length})\n\n`;
            deps.forEach(d => { md += `- ${d.name} ${d.version}\n`; });
            md += '\n';
        });
    }

    // Data Dictionary
    if (repoData.dictionary.length) {
        md += `## Data Dictionary\n\n`;
        repoData.dictionary.forEach(t => {
            md += `### ${t.name}\n\n`;
            if (t.source) md += `_Source: ${t.source}_\n\n`;
            if (t.columns.length) {
                md += '| Column | Type | Constraints | Default | FK | Description |\n';
                md += '|--------|------|-------------|---------|----|---------|\n';
                t.columns.forEach(c => {
                    const cons = [c.pk&&'PK',c.unique&&'UQ',c.indexed&&'IDX',c.nullable&&'NULL'].filter(Boolean).join(',');
                    const typeStr = c.length ? `${c.type}(${c.length})` : c.type;
                    md += `| ${c.name} | \`${typeStr}\` | ${cons||'-'} | ${c.defaultVal||'-'} | ${c.fk||'-'} | ${c.description||'-'} |\n`;
                });
                md += '\n';
            }
        });
    }

    const blob = new Blob([md], { type: 'text/markdown' });
    download(`${m.name}_report.md`, blob);
}

function exportHTML() {
    const m = repoData.meta;
    const totalBytes = Object.values(repoData.languages).reduce((s,v)=>s+v,0)||1;
    let html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${m.full_name} - Analysis</title>
<style>body{font-family:-apple-system,sans-serif;max-width:1100px;margin:2rem auto;padding:0 1.5rem;background:#fafbfc;color:#1f2937}
h1{color:#1e40af}h2{margin-top:2rem;border-bottom:2px solid #e5e7eb;padding-bottom:0.5rem}h3{margin-top:1.5rem;color:#374151}
table{width:100%;border-collapse:collapse;margin:1rem 0;font-size:0.82rem}
th{background:#1e40af;color:#fff;padding:0.5rem}td{padding:0.5rem;border-bottom:1px solid #e5e7eb}
tr:nth-child(even) td{background:#f9fafb}code{background:#f3f4f6;padding:0.15rem 0.4rem;border-radius:3px;font-size:0.8rem}
.stat-row{display:flex;gap:1rem;flex-wrap:wrap;margin:1rem 0}.stat{background:#eff6ff;padding:0.75rem 1.25rem;border-radius:8px;text-align:center}
.stat-v{font-size:1.3rem;font-weight:700;color:#1e40af}.stat-l{font-size:0.72rem;color:#6b7280;text-transform:uppercase}</style></head><body>
<h1>${esc(m.full_name)}</h1><p>${esc(m.description||'')}</p>
<div class="stat-row">
<div class="stat"><div class="stat-v">${m.stars}</div><div class="stat-l">Stars</div></div>
<div class="stat"><div class="stat-v">${m.forks}</div><div class="stat-l">Forks</div></div>
<div class="stat"><div class="stat-v">${m.open_issues}</div><div class="stat-l">Issues</div></div>
<div class="stat"><div class="stat-v">${formatSize(m.size)}</div><div class="stat-l">Size</div></div>
<div class="stat"><div class="stat-v">${m.license}</div><div class="stat-l">License</div></div>
</div>
<h2>Languages</h2><table><tr><th>Language</th><th>Percentage</th></tr>`;
    Object.entries(repoData.languages).forEach(([l,b]) => { html += `<tr><td>${l}</td><td>${(b/totalBytes*100).toFixed(1)}%</td></tr>`; });
    html += '</table>';

    if (Object.keys(repoData.dependencies).length) {
        html += '<h2>Dependencies</h2>';
        Object.entries(repoData.dependencies).forEach(([mgr, deps]) => {
            html += `<h3>${mgr} (${deps.length})</h3><table><tr><th>Package</th><th>Version</th></tr>`;
            deps.forEach(d => { html += `<tr><td>${esc(d.name)}</td><td>${esc(d.version)}</td></tr>`; });
            html += '</table>';
        });
    }

    if (repoData.dictionary.length) {
        html += '<h2>Data Dictionary</h2>';
        repoData.dictionary.forEach(t => {
            html += `<h3>${esc(t.name)}</h3>`;
            if (t.columns.length) {
                html += '<table><tr><th>Column</th><th>Type</th><th>Constraints</th><th>Default</th><th>FK</th><th>Description</th></tr>';
                t.columns.forEach(c => {
                    const cons = [c.pk&&'PK',c.unique&&'UQ',c.indexed&&'IDX',c.nullable&&'NULL'].filter(Boolean).join(', ');
                    html += `<tr><td><strong>${esc(c.name)}</strong></td><td><code>${esc(c.length?c.type+'('+c.length+')':c.type)}</code></td><td>${cons||'-'}</td><td>${esc(c.defaultVal||'-')}</td><td>${esc(c.fk||'-')}</td><td>${esc(c.description||'-')}</td></tr>`;
                });
                html += '</table>';
            }
        });
    }
    html += '</body></html>';
    const blob = new Blob([html], { type: 'text/html' });
    download(`${m.name}_report.html`, blob);
}

function download(filename, blob) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = filename; a.click(); URL.revokeObjectURL(a.href);
}

// ===== Schema Import (paste DESCRIBE TABLE / SHOW COLUMNS / INFORMATION_SCHEMA output) =====

function dictImportSchema() {
    const modal = document.createElement('div');
    modal.id = 'schema-import-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:9999;display:flex;align-items:center;justify-content:center;padding:1rem';
    modal.innerHTML = `
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:1.5rem;width:100%;max-width:750px;max-height:90vh;overflow-y:auto">
        <h3 style="margin-bottom:0.5rem;font-size:1rem">Import Schema from Database</h3>
        <p style="font-size:0.78rem;color:var(--text-muted);margin-bottom:1rem">
            Paste the output of any of these queries. The tool will auto-detect the format and update column types in the Data Dictionary.
        </p>
        <div style="background:var(--surface-2);border-radius:8px;padding:0.75rem;margin-bottom:1rem;font-size:0.72rem;font-family:'SF Mono',monospace">
            <div style="margin-bottom:0.4rem;color:var(--text-muted)">-- Snowflake</div>
            <div>DESCRIBE TABLE schema.table_name;</div>
            <div style="margin-top:0.6rem;color:var(--text-muted)">-- PostgreSQL / MySQL</div>
            <div>SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'your_table';</div>
            <div style="margin-top:0.6rem;color:var(--text-muted)">-- Oracle</div>
            <div>SELECT column_name, data_type, data_length FROM all_tab_columns WHERE table_name = 'YOUR_TABLE';</div>
            <div style="margin-top:0.6rem;color:var(--text-muted)">-- SQL Server</div>
            <div>sp_columns 'your_table';</div>
        </div>
        <div style="margin-bottom:0.75rem">
            <label style="font-size:0.78rem;font-weight:600;display:block;margin-bottom:0.3rem">Target table (optional — auto-detects if only one table in dictionary)</label>
            <select id="schema-import-table" style="width:100%;padding:0.5rem 0.75rem;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;color:var(--text);font-size:0.82rem">
                <option value="">Auto-match by column names</option>
                ${repoData.dictionary.map((t, i) => `<option value="${i}">${esc(t.name)} (${t.columns.length} cols)</option>`).join('')}
            </select>
        </div>
        <textarea id="schema-import-input" rows="12" placeholder="Paste query output here...&#10;&#10;Example (tab or pipe separated):&#10;COLUMN_NAME    DATA_TYPE    NULLABLE&#10;USER_ID        NUMBER(38,0) N&#10;USER_NAME      VARCHAR(256) Y&#10;CREATED_AT     TIMESTAMP_NTZ Y" style="width:100%;padding:0.75rem;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;color:var(--text);font-size:0.78rem;font-family:'SF Mono',monospace;resize:vertical"></textarea>
        <div id="schema-import-status" style="font-size:0.75rem;margin-top:0.5rem;min-height:1.2em"></div>
        <div style="display:flex;gap:0.75rem;margin-top:1rem;justify-content:flex-end">
            <button class="btn btn-ghost" onclick="document.getElementById('schema-import-modal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="dictProcessSchemaImport()">Apply Types</button>
        </div>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
}

function dictProcessSchemaImport() {
    const input = document.getElementById('schema-import-input').value.trim();
    const statusEl = document.getElementById('schema-import-status');
    if (!input) { statusEl.textContent = 'Please paste schema output.'; statusEl.style.color = 'var(--danger)'; return; }

    // Parse the pasted schema
    const parsed = parseSchemaOutput(input);
    if (!parsed.length) {
        statusEl.textContent = 'Could not parse any columns. Check the format (tab/pipe/comma separated with column_name and data_type).';
        statusEl.style.color = 'var(--danger)';
        return;
    }

    // Determine target table
    const tableSelect = document.getElementById('schema-import-table').value;
    let matchedCount = 0;

    if (tableSelect !== '') {
        // Explicit target table
        const tableIdx = parseInt(tableSelect);
        matchedCount = applySchemaToTable(repoData.dictionary[tableIdx], parsed);
    } else {
        // Auto-match: apply to any table whose columns overlap
        for (const table of repoData.dictionary) {
            matchedCount += applySchemaToTable(table, parsed);
        }
    }

    if (matchedCount > 0) {
        statusEl.innerHTML = `<span style="color:var(--success)">&#10003; Updated ${matchedCount} column type(s). Refreshing view...</span>`;
        setTimeout(() => {
            document.getElementById('schema-import-modal').remove();
            switchTab('dictionary');
        }, 800);
    } else {
        statusEl.textContent = `No matching columns found. Parsed ${parsed.length} entries but none matched existing columns.`;
        statusEl.style.color = 'var(--warning)';
    }
}

function applySchemaToTable(table, parsedCols) {
    let count = 0;
    for (const col of table.columns) {
        const match = parsedCols.find(p => p.name.toUpperCase() === col.name.toUpperCase());
        if (match) {
            col.type = match.type;
            if (match.length) col.length = match.length;
            if (match.nullable !== undefined) col.nullable = match.nullable;
            count++;
        }
    }
    return count;
}

function parseSchemaOutput(text) {
    const results = [];
    const lines = text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('--'));

    // Detect separator: pipe, tab, or multi-space
    const firstDataLine = lines.find(l => !l.startsWith('+') && !l.startsWith('|--') && !/^[-=]+$/.test(l));
    if (!firstDataLine) return results;

    let separator = '\t';
    if (firstDataLine.includes('|')) separator = '|';
    else if (firstDataLine.includes('\t')) separator = '\t';
    else separator = /\s{2,}/; // multi-space

    // Find header line (contains column_name or name)
    let headerIdx = -1;
    let nameCol = -1, typeCol = -1, nullCol = -1, lengthCol = -1;

    for (let i = 0; i < Math.min(lines.length, 5); i++) {
        const parts = lines[i].split(separator).map(s => s.trim().replace(/^\||\|$/g, '').trim());
        const lower = parts.map(p => p.toLowerCase());
        const ni = lower.findIndex(h => /^(column_?name|name|col_?name|field)$/.test(h));
        const ti = lower.findIndex(h => /^(data_?type|type|column_?type|udt_?name|type_?name)$/.test(h));
        if (ni !== -1 && ti !== -1) {
            headerIdx = i;
            nameCol = ni;
            typeCol = ti;
            nullCol = lower.findIndex(h => /^(is_?nullable|nullable|null\?|null)$/.test(h));
            lengthCol = lower.findIndex(h => /^(character_maximum_length|data_?length|length|max_?length)$/.test(h));
            break;
        }
    }

    // If no header found, try positional (Snowflake DESCRIBE output: name | type | kind | null? | ...)
    if (headerIdx === -1) {
        // Assume first column is name, second is type
        nameCol = 0;
        typeCol = 1;
        headerIdx = -1; // no header to skip

        // Check if first line looks like a header by checking if the second column is a known type
        const testParts = lines[0].split(separator).map(s => s.trim().replace(/^\||\|$/g, '').trim());
        if (testParts.length >= 2 && /^(name|column|field)/i.test(testParts[0])) {
            headerIdx = 0; // skip it
            // Try to find null column
            const lower = testParts.map(p => p.toLowerCase());
            nullCol = lower.findIndex(h => /null/.test(h));
        }
    }

    const startLine = headerIdx + 1;
    for (let i = startLine; i < lines.length; i++) {
        const line = lines[i];
        // Skip separator lines
        if (/^[-+=|]+$/.test(line.replace(/\s/g, ''))) continue;
        if (line.startsWith('+')) continue;

        const parts = line.split(separator).map(s => s.trim().replace(/^\||\|$/g, '').trim());
        if (parts.length < 2) continue;

        const rawName = parts[nameCol];
        const rawType = parts[typeCol];
        if (!rawName || !rawType) continue;
        // Skip if name looks like a separator
        if (/^[-=]+$/.test(rawName)) continue;

        // Parse type and optional length: VARCHAR(256), NUMBER(38,0), etc.
        let type = rawType.toUpperCase();
        let length = '';
        const typeMatch = rawType.match(/^(\w+)\s*\(([^)]+)\)/);
        if (typeMatch) {
            type = typeMatch[1].toUpperCase();
            length = typeMatch[2];
        }

        // Nullable
        let nullable = true;
        if (nullCol !== -1 && parts[nullCol]) {
            const nv = parts[nullCol].toUpperCase();
            nullable = nv === 'Y' || nv === 'YES' || nv === 'TRUE' || nv === 'NULL';
        }

        // Length from separate column
        if (!length && lengthCol !== -1 && parts[lengthCol] && /^\d+$/.test(parts[lengthCol])) {
            length = parts[lengthCol];
        }

        results.push({ name: rawName.toUpperCase(), type, length, nullable });
    }

    return results;
}

// ===== Data Dictionary CRUD, Filter, Export =====

function dictFilter() {
    const query = (document.getElementById('dict-search').value || '').toLowerCase().trim();
    const sourceFilter = document.getElementById('dict-source-filter').value;
    const typeFilter = document.getElementById('dict-type-filter').value;
    const cards = document.querySelectorAll('#dict-tables .dict-table-card');
    let visible = 0;

    cards.forEach((card, idx) => {
        const t = repoData.dictionary[idx];
        if (!t) { card.style.display = 'none'; return; }

        let show = true;
        // Text search — match table name or any column name
        if (query) {
            const nameMatch = t.name.toLowerCase().includes(query);
            const colMatch = t.columns.some(c => c.name.toLowerCase().includes(query) || (c.description || '').toLowerCase().includes(query));
            show = nameMatch || colMatch;
        }
        // Source filter
        if (show && sourceFilter) show = (t.source || '') === sourceFilter;
        // Type filter
        if (show && typeFilter) {
            if (typeFilter === 'pk') show = t.columns.some(c => c.pk);
            else if (typeFilter === 'fk') show = t.columns.some(c => c.fk);
            else if (typeFilter === 'nullable') show = t.columns.some(c => c.nullable);
            else if (typeFilter === 'indexed') show = t.columns.some(c => c.indexed);
        }

        card.style.display = show ? '' : 'none';
        if (show) visible++;
    });

    document.getElementById('dict-filter-count').textContent = `Showing ${visible} table(s)`;
}

// --- Add Table ---
function dictAddTable() {
    const name = prompt('New table name:');
    if (!name || !name.trim()) return;
    repoData.dictionary.push({ name: name.trim(), description: '', columns: [], source: 'manual' });
    switchTab('dictionary');
}

// --- Edit Table ---
function dictEditTable(ti) {
    const t = repoData.dictionary[ti];
    if (!t) return;
    const newName = prompt('Table name:', t.name);
    if (newName === null) return;
    const newDesc = prompt('Table description:', t.description || '');
    t.name = newName.trim() || t.name;
    t.description = newDesc || '';
    switchTab('dictionary');
}

// --- Delete Table ---
function dictDeleteTable(ti) {
    const t = repoData.dictionary[ti];
    if (!t) return;
    if (!confirm(`Delete table "${t.name}" and all its ${t.columns.length} columns?`)) return;
    repoData.dictionary.splice(ti, 1);
    switchTab('dictionary');
}

// --- Add Column ---
function dictAddCol(ti) {
    const t = repoData.dictionary[ti];
    if (!t) return;
    const name = prompt('Column name:');
    if (!name || !name.trim()) return;
    const type = prompt('Column type (e.g., VARCHAR, INTEGER, TIMESTAMP):', 'VARCHAR') || 'VARCHAR';
    t.columns.push({
        name: name.trim().toUpperCase(), type: type.toUpperCase(), length: '',
        pk: false, nullable: true, unique: false, indexed: false,
        autoIncrement: false, defaultVal: '', fk: '', description: '', examples: ''
    });
    switchTab('dictionary');
}

// --- Edit Column (modal-like prompt flow) ---
function dictEditCol(ti, ci) {
    const t = repoData.dictionary[ti];
    if (!t) return;
    const c = t.columns[ci];
    if (!c) return;

    const name = prompt('Column name:', c.name);
    if (name === null) return;
    const type = prompt('Type:', c.type);
    const length = prompt('Length (blank if none):', c.length || '');
    const defaultVal = prompt('Default value (blank if none):', c.defaultVal || '');
    const fk = prompt('FK reference (e.g., table.column, blank if none):', c.fk || '');
    const description = prompt('Description:', c.description || '');
    const examples = prompt('Example values:', c.examples || '');
    const pk = confirm('Is this a Primary Key?');
    const nullable = confirm('Is this Nullable?');
    const unique = confirm('Is this Unique?');
    const indexed = confirm('Is this Indexed?');

    c.name = (name || c.name).trim().toUpperCase();
    c.type = (type || c.type).toUpperCase();
    c.length = length || '';
    c.defaultVal = defaultVal || '';
    c.fk = fk || '';
    c.description = description || '';
    c.examples = examples || '';
    c.pk = pk;
    c.nullable = nullable;
    c.unique = unique;
    c.indexed = indexed;

    switchTab('dictionary');
}

// --- Delete Column ---
function dictDeleteCol(ti, ci) {
    const t = repoData.dictionary[ti];
    if (!t) return;
    const c = t.columns[ci];
    if (!confirm(`Delete column "${c.name}" from table "${t.name}"?`)) return;
    t.columns.splice(ci, 1);
    switchTab('dictionary');
}

// --- Export: JSON ---
function dictExportJSON() {
    const output = repoData.dictionary.map(t => ({
        table: t.name, description: t.description || '', source: t.source || '',
        columns: t.columns.map(c => ({
            name: c.name, type: c.type, length: c.length || null,
            primaryKey: c.pk, nullable: c.nullable, unique: c.unique, indexed: c.indexed,
            autoIncrement: c.autoIncrement, default: c.defaultVal || null,
            foreignKey: c.fk || null, description: c.description || '', examples: c.examples || ''
        }))
    }));
    const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' });
    download(`${repoData.meta.name}_data_dictionary.json`, blob);
}

// --- Export: Markdown ---
function dictExportMD() {
    let md = `# Data Dictionary: ${repoData.meta.name}\n\n`;
    md += `> Generated from ${repoData.meta.full_name}\n\n`;
    md += `**Tables:** ${repoData.dictionary.length} | **Columns:** ${repoData.dictionary.reduce((s,t)=>s+t.columns.length,0)}\n\n---\n\n`;

    repoData.dictionary.forEach(t => {
        md += `## ${t.name}\n\n`;
        if (t.description) md += `*${t.description}*\n\n`;
        if (t.source) md += `Source: \`${t.source}\`\n\n`;
        if (t.columns.length) {
            md += '| Column | Type | Constraints | Default | FK | Description |\n';
            md += '|--------|------|-------------|---------|-----|-------------|\n';
            t.columns.forEach(c => {
                const cons = [c.pk&&'PK',c.unique&&'UQ',c.indexed&&'IDX',c.nullable&&'NULL',c.autoIncrement&&'AUTO'].filter(Boolean).join(', ');
                const typeStr = c.length ? `${c.type}(${c.length})` : c.type;
                md += `| ${c.name} | \`${typeStr}\` | ${cons||'-'} | ${c.defaultVal||'-'} | ${c.fk||'-'} | ${c.description||'-'} |\n`;
            });
        }
        md += '\n';
    });

    const blob = new Blob([md], { type: 'text/markdown' });
    download(`${repoData.meta.name}_data_dictionary.md`, blob);
}

// --- Export: CSV ---
function dictExportCSV() {
    let csv = 'Table,Column,Type,Length,PK,Nullable,Unique,Indexed,AutoIncrement,Default,FK,Description,Examples\n';
    repoData.dictionary.forEach(t => {
        t.columns.forEach(c => {
            csv += [t.name, c.name, c.type, c.length||'', c.pk?'Y':'N', c.nullable?'Y':'N', c.unique?'Y':'N', c.indexed?'Y':'N', c.autoIncrement?'Y':'N', c.defaultVal||'', c.fk||'', `"${(c.description||'').replace(/"/g,'""')}"`, `"${(c.examples||'').replace(/"/g,'""')}"`].join(',') + '\n';
        });
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    download(`${repoData.meta.name}_data_dictionary.csv`, blob);
}

// --- Export: SQL DDL ---
function dictExportSQL() {
    let ddl = `-- Data Dictionary DDL: ${repoData.meta.name}\n-- Generated from GitAnatomy analysis\n\n`;
    repoData.dictionary.forEach(t => {
        if (!t.columns.length) return;
        ddl += `CREATE TABLE ${t.name} (\n`;
        const lines = t.columns.map(c => {
            let line = `    ${c.name} ${c.type}`;
            if (c.length) line += `(${c.length})`;
            if (c.pk) line += ' PRIMARY KEY';
            if (c.autoIncrement) line += ' AUTOINCREMENT';
            if (!c.nullable && !c.pk) line += ' NOT NULL';
            if (c.unique) line += ' UNIQUE';
            if (c.defaultVal) line += ` DEFAULT ${c.defaultVal}`;
            if (c.fk) line += ` /* FK: ${c.fk} */`;
            if (c.description) line += ` /* ${c.description} */`;
            return line;
        });
        ddl += lines.join(',\n') + '\n);\n\n';
    });
    const blob = new Blob([ddl], { type: 'text/sql' });
    download(`${repoData.meta.name}_data_dictionary.sql`, blob);
}
