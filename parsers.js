/* Parsers for extracting schema definitions from source files */

const Parsers = {
    // Detect file type and route to correct parser
    parseFile(filename, content) {
        const ext = filename.split('.').pop().toLowerCase();
        const lc = content.toLowerCase();

        if (ext === 'sql' || ext === 'ddl') return this.parseSQL(content, filename);
        if (ext === 'prisma') return this.parsePrisma(content, filename);
        if (filename.includes('models.py') || (ext === 'py' && lc.includes('class ') && (lc.includes('models.model') || lc.includes('base') || lc.includes('column(')))) return this.parseSQLAlchemy(content, filename);
        if (ext === 'py' && lc.includes('class migration')) return this.parseDjangoMigration(content, filename);
        if (ext === 'rb' && lc.includes('create_table')) return this.parseRailsMigration(content, filename);
        if ((ext === 'ts' || ext === 'js') && (lc.includes('@entity') || lc.includes('@column'))) return this.parseTypeORM(content, filename);
        if ((ext === 'ts' || ext === 'js') && lc.includes('sequelize')) return this.parseSequelize(content, filename);
        if ((ext === 'json' || ext === 'yaml' || ext === 'yml') && (lc.includes('"type"') || lc.includes('properties'))) return this.parseJSONSchema(content, filename);
        return [];
    },

    // --- SQL Parser (CREATE TABLE + query-based extraction) ---
    parseSQL(content, filename) {
        const tables = [];
        let match;
        // Strip comments to avoid false matches inside commented-out code
        content = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');

        // 1. Try CREATE TABLE statements with explicit column definitions: CREATE TABLE name (col1 TYPE, ...)
        const tableRegex = /CREATE\s+(?:OR\s+REPLACE\s+)?(?:TEMPORARY\s+|TRANSIENT\s+|VOLATILE\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?(\w+(?:\.\w+)*)[`"']?\s*\(([\s\S]*?)\)\s*;/gi;
        while ((match = tableRegex.exec(content)) !== null) {
            const tableName = match[1].replace(/.*\./, '');
            const body = match[2];
            const columns = this.parseSQLColumns(body);
            if (columns.length) tables.push({ name: tableName, description: '', columns, source: filename });
        }

        // 2. Try CREATE TABLE AS SELECT / CREATE OR REPLACE TABLE ... AS
        // Split by CREATE statements to handle each independently
        const ctasBlocks = content.split(/(?=CREATE\s+(?:OR\s+REPLACE\s+)?(?:TEMPORARY\s+|TRANSIENT\s+|VOLATILE\s+)?TABLE)/i);
        for (const block of ctasBlocks) {
            const ctasMatch = block.match(/^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:TEMPORARY\s+|TRANSIENT\s+|VOLATILE\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?([\w.]+)[`"']?\s[\s\S]*?\bAS[\s(]/i);
            if (!ctasMatch) continue;
            const tableName = ctasMatch[1].replace(/.*\./, '');
            if (tables.find(t => t.name.toUpperCase() === tableName.toUpperCase())) continue;
            const columns = this.extractColumnsFromSelect(block);
            if (columns.length) {
                tables.push({ name: tableName, description: 'Created from query', columns, source: filename });
            } else {
                // Still register the table even if SELECT * or unparseable
                tables.push({ name: tableName, description: 'Created from query (columns not extractable — uses SELECT * or complex expression)', columns: [{ name: '*', type: '(all columns from source)', length: '', pk: false, nullable: true, unique: false, indexed: false, autoIncrement: false, defaultVal: '', fk: '', description: 'All columns inherited from source table(s)', examples: '' }], source: filename });
            }
        }

        // 3. Also extract from CTE/SELECT/INSERT/MERGE patterns (always run, not just when empty)
        const extracted = this.extractFromQueryFile(content, filename);
        for (const t of extracted) {
            if (!tables.find(existing => existing.name === t.name)) {
                tables.push(t);
            }
        }

        return tables;
    },

    // Extract column aliases from a SELECT statement
    extractColumnsFromSelect(sql) {
        const columns = [];
        // Strip comments before parsing
        sql = sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');
        // Find the LAST top-level SELECT...FROM (at parenthesis depth 0)
        // This skips SELECTs inside CTEs/subqueries which are always wrapped in parentheses
        let depth = 0;
        let lastTopSelectIdx = -1;
        const upperSQL = sql.toUpperCase();
        for (let i = 0; i < sql.length; i++) {
            if (sql[i] === '(') depth++;
            else if (sql[i] === ')') depth--;
            else if (depth === 0 && upperSQL.startsWith('SELECT', i)) {
                // Verify it's a word boundary (not part of another word)
                const before = i > 0 ? sql[i - 1] : ' ';
                if (/[\s\n\r(;]/.test(before) || i === 0) {
                    lastTopSelectIdx = i;
                }
            }
        }
        let targetSQL = sql;
        if (lastTopSelectIdx > 0) {
            targetSQL = sql.slice(lastTopSelectIdx);
        }
        // Extract the column clause between SELECT and the top-level FROM
        // Use depth tracking to skip FROM inside subqueries/function calls
        const selectKw = targetSQL.match(/^SELECT\s+(?:DISTINCT\s+|ALL\s+|TOP\s+\d+\s+)?/i);
        if (!selectKw) return columns;
        let colStart = selectKw[0].length;
        let fromIdx = -1;
        let d = 0;
        const upperTarget = targetSQL.toUpperCase();
        for (let i = colStart; i < targetSQL.length; i++) {
            if (targetSQL[i] === '(') d++;
            else if (targetSQL[i] === ')') d--;
            else if (d === 0 && upperTarget.startsWith('FROM', i)) {
                // Check word boundary
                const before = i > 0 ? targetSQL[i - 1] : ' ';
                const after = i + 4 < targetSQL.length ? targetSQL[i + 4] : ' ';
                if (/[\s\n\r)]/.test(before) && /[\s\n\r(]/.test(after)) {
                    fromIdx = i;
                    break;
                }
            }
        }
        if (fromIdx === -1) return columns;
        const selectClause = targetSQL.slice(colStart, fromIdx).trim();

        // Split by commas (respecting parentheses)
        const parts = this.splitSelectColumns(selectClause);
        for (const part of parts) {
            const trimmed = part.trim();
            if (!trimmed || trimmed === '*') continue;

            // Get the alias (last word after AS, or last word in expression)
            let colName = '';
            const asMatch = trimmed.match(/\bAS\s+[`"']?(\w+)[`"']?\s*$/i);
            if (asMatch) {
                colName = asMatch[1];
            } else {
                // Last identifier in the expression (e.g., table.column → column)
                const lastIdent = trimmed.match(/[`"']?(\w+)[`"']?\s*$/);
                if (lastIdent) colName = lastIdent[1];
            }
            if (!colName || /^(end|then|else|when|and|or|as|from|select)$/i.test(colName)) continue;

            // Infer actual data type from expression and column name
            const inferredType = this.inferSQLType(trimmed, colName);

            columns.push({
                name: colName.toUpperCase(), type: inferredType, length: '',
                pk: false, nullable: true, unique: false, indexed: false,
                autoIncrement: false, defaultVal: '', fk: '', description: '', examples: ''
            });
        }
        return columns;
    },

    // Infer SQL data type from a SQL expression (database-agnostic)
    inferSQLType(expr, colName) {
        const up = expr.toUpperCase().trim();

        // 1. Explicit CAST / TRY_CAST / CONVERT / ::TYPE
        const castMatch = up.match(/(?:TRY_)?CAST\s*\([^)]*\s+AS\s+(\w+(?:\s*\([^)]*\))?)\s*\)/);
        if (castMatch) return this.normalizeSQLType(castMatch[1]);
        const colonCast = up.match(/::\s*(\w+(?:\s*\([^)]*\))?)\s*$/);
        if (colonCast) return this.normalizeSQLType(colonCast[1]);
        // Mid-expression :: cast (e.g., expr::VARCHAR AS alias)
        const midCast = up.match(/::\s*(\w+(?:\s*\([^)]*\))?)/);
        if (midCast) return this.normalizeSQLType(midCast[1]);
        // SQL Server CONVERT(type, expr)
        const convertMatch = up.match(/CONVERT\s*\(\s*(\w+(?:\s*\([^)]*\))?)\s*,/);
        if (convertMatch) return this.normalizeSQLType(convertMatch[1]);

        // 2. Aggregate / numeric functions → INTEGER/NUMERIC
        if (/^\s*(?:COUNT|COUNT_IF|APPROX_COUNT_DISTINCT|COUNT_DISTINCT|COUNT_BIG)\s*\(/i.test(up)) return 'INTEGER';
        if (/^\s*(?:SUM|SUM_IF)\s*\(/i.test(up)) return 'NUMERIC';
        if (/^\s*(?:AVG|MEDIAN|STDDEV|STDDEV_POP|STDDEV_SAMP|VARIANCE|VAR_POP|VAR_SAMP|PERCENTILE_CONT|PERCENTILE_DISC|CORR|COVAR_POP|COVAR_SAMP)\s*\(/i.test(up)) return 'FLOAT';
        if (/^\s*(?:MIN|MAX)\s*\(/i.test(up)) return 'NUMERIC';
        if (/^\s*(?:ROW_NUMBER|RANK|DENSE_RANK|NTILE|CUME_DIST|PERCENT_RANK|LAG|LEAD)\s*\(/i.test(up)) return 'INTEGER';
        if (/^\s*(?:ROUND|FLOOR|CEIL|CEILING|TRUNC|TRUNCATE|MOD|ABS|POWER|SQRT|LN|LOG|LOG2|LOG10|EXP|SIGN|FACTORIAL|PI|DEGREES|RADIANS|ACOS|ASIN|ATAN|ATAN2|COS|SIN|TAN|COT)\s*\(/i.test(up)) return 'NUMERIC';
        if (/^\s*(?:DATEDIFF|TIMESTAMPDIFF|TIMEDIFF|MONTHS_BETWEEN|DAYOFWEEK|DAYOFYEAR|WEEK|WEEKOFYEAR|QUARTER|YEAR|MONTH|DAY|HOUR|MINUTE|SECOND|EXTRACT|DATE_PART|DATEPART|JULIAN_DAY|EPOCH)\s*\(/i.test(up)) return 'INTEGER';
        if (/^\s*(?:LEN|LENGTH|CHAR_LENGTH|CHARACTER_LENGTH|OCTET_LENGTH|BIT_LENGTH|POSITION|CHARINDEX|INSTR|LOCATE|REGEXP_COUNT|ARRAY_SIZE|ARRAY_LENGTH|CARDINALITY|JSON_LENGTH|JSON_ARRAY_LENGTH)\s*\(/i.test(up)) return 'INTEGER';

        // 3. String functions → VARCHAR
        if (/^\s*(?:CONCAT|UPPER|LOWER|TRIM|LTRIM|RTRIM|LPAD|RPAD|REPLACE|REGEXP_REPLACE|SUBSTR|SUBSTRING|LEFT|RIGHT|REPEAT|REVERSE|INITCAP|TRANSLATE|SPLIT_PART|FORMAT|PRINTF|SPRINTF|QUOTE|QUOTENAME)\s*\(/i.test(up)) return 'VARCHAR';
        if (/^\s*(?:MD5|SHA1|SHA2|SHA256|SHA512|BASE64_ENCODE|BASE64_DECODE|HEX|UNHEX|HEX_ENCODE|HEX_DECODE|UUID|UUID_STRING|NEWID|GEN_RANDOM_UUID|GENERATE_UUID)\s*\(/i.test(up)) return 'VARCHAR';
        if (/^\s*(?:TO_CHAR|TO_VARCHAR|TO_HEX|CHR|CHAR|ASCII|SOUNDEX|METAPHONE|LISTAGG|GROUP_CONCAT|STRING_AGG|ARRAY_TO_STRING|CONCAT_WS)\s*\(/i.test(up)) return 'VARCHAR';
        if (/^\s*(?:NVL|NVL2|IFNULL|ISNULL|COALESCE|NULLIF)\s*\(/i.test(up)) return 'VARCHAR';
        if (/^\s*(?:GET_PATH|GET|OBJECT_KEYS|JSON_EXTRACT_SCALAR|JSON_VALUE|JSON_QUERY)\s*\(/i.test(up)) return 'VARCHAR';

        // 4. Date/time functions → DATE/TIMESTAMP
        if (/^\s*(?:CURRENT_TIMESTAMP|SYSDATE|SYSTIMESTAMP|LOCALTIMESTAMP|GETDATE|GETUTCDATE|NOW|CLOCK_TIMESTAMP|STATEMENT_TIMESTAMP|TRANSACTION_TIMESTAMP)\s*\(?\)?/i.test(up)) return 'TIMESTAMP';
        if (/^\s*(?:CURRENT_DATE|CURDATE|TODAY)\s*\(?\)?/i.test(up)) return 'DATE';
        if (/^\s*(?:CURRENT_TIME|CURTIME)\s*\(?\)?/i.test(up)) return 'TIME';
        if (/^\s*(?:TO_DATE|DATE|TRY_TO_DATE|STR_TO_DATE|DATE_TRUNC|TRUNC|DATEADD|DATE_ADD|DATE_SUB|ADD_MONTHS|LAST_DAY|NEXT_DAY|MAKEDATE|DATE_FROM_PARTS)\s*\(/i.test(up)) return 'DATE';
        if (/^\s*(?:TO_TIMESTAMP|TO_TIMESTAMP_NTZ|TO_TIMESTAMP_LTZ|TO_TIMESTAMP_TZ|TRY_TO_TIMESTAMP|TIMESTAMP|TIMESTAMP_NTZ|TIMESTAMP_LTZ|CONVERT_TIMEZONE|FROM_UNIXTIME|FROM_UTC_TIMESTAMP|TO_UTC_TIMESTAMP|TIMESTAMP_FROM_PARTS)\s*\(/i.test(up)) return 'TIMESTAMP';
        if (/^\s*(?:TO_TIME|TIME|MAKETIME|TIME_FROM_PARTS)\s*\(/i.test(up)) return 'TIME';

        // 5. Boolean functions / comparisons → BOOLEAN
        if (/^\s*(?:TRUE|FALSE)\s*$/i.test(up)) return 'BOOLEAN';
        if (/^\s*(?:IS_NULL_VALUE|IS_INTEGER|IS_DECIMAL|IS_DOUBLE|IS_CHAR|IS_BOOLEAN|IS_DATE|IS_TIMESTAMP|IS_ARRAY|IS_OBJECT|IS_NUMBER|IS_REAL|ISNAN|ISINF)\s*\(/i.test(up)) return 'BOOLEAN';
        if (/^\s*(?:BOOLAND_AGG|BOOLOR_AGG|BOOL_AND|BOOL_OR|EVERY|SOME|ANY)\s*\(/i.test(up)) return 'BOOLEAN';
        if (/^\s*(?:CONTAINS|STARTSWITH|ENDSWITH|REGEXP_LIKE|RLIKE|LIKE|ILIKE|SIMILAR\s+TO|EXISTS|IN)\s*\(/i.test(up)) return 'BOOLEAN';

        // 6. Semi-structured / JSON / Array functions → VARIANT/ARRAY/OBJECT/JSON
        if (/^\s*(?:PARSE_JSON|TO_VARIANT|TRY_PARSE_JSON|JSON_PARSE|JSONB?_BUILD_OBJECT|TO_JSON|TO_JSONB|ROW_TO_JSON)\s*\(/i.test(up)) return 'JSON';
        if (/^\s*(?:ARRAY_CONSTRUCT|ARRAY_AGG|ARRAY_APPEND|ARRAY_PREPEND|ARRAY_SLICE|ARRAY_CAT|ARRAY_COMPACT|ARRAY_DISTINCT|ARRAY_FLATTEN|ARRAY_INTERSECTION|STRTOK_TO_ARRAY|SPLIT|STRING_TO_ARRAY|JSONB?_BUILD_ARRAY|ARRAY)\s*\(/i.test(up)) return 'ARRAY';
        if (/^\s*(?:OBJECT_CONSTRUCT|OBJECT_AGG|OBJECT_INSERT|OBJECT_DELETE|JSONB?_OBJECT|MAP_FROM_ENTRIES|STRUCT)\s*\(/i.test(up)) return 'OBJECT';

        // 7. Numeric literals
        if (/^\s*-?\d+\s*$/.test(up)) return 'INTEGER';
        if (/^\s*-?\d+\.\d+\s*$/.test(up)) return 'NUMERIC';

        // 8. String literals
        if (/^\s*'[^']*'\s*$/.test(expr.trim())) return 'VARCHAR';

        // 9. CASE/IFF/IF — try to infer from the THEN clause
        if (/^\s*(?:CASE|IFF|IF)\s*[\s(]/i.test(up)) {
            const thenMatch = up.match(/THEN\s+(\S+)/i) || up.match(/IFF\s*\([^,]+,\s*(\S+)/i) || up.match(/IF\s*\([^,]+,\s*(\S+)/i);
            if (thenMatch) {
                const thenVal = thenMatch[1];
                if (/^-?\d+$/.test(thenVal)) return 'INTEGER';
                if (/^-?\d+\.\d+$/.test(thenVal)) return 'NUMERIC';
                if (/^'/.test(thenVal)) return 'VARCHAR';
                if (/^(TRUE|FALSE)$/i.test(thenVal)) return 'BOOLEAN';
                if (/^NULL$/i.test(thenVal)) {} // skip NULL, check next
            }
            return 'VARCHAR'; // default for CASE
        }

        // 10. Column references with common naming patterns (works across all DBs)
        // Check both the expression and the resolved column name
        const nameToCheck = (colName || '').toUpperCase() || up;
        if (/_ID\s*$|_KEY\s*$|_NUM\s*$|_COUNT\s*$|_QTY\s*$|_AMOUNT\s*$|_TOTAL\s*$|_SUM\s*$|_RATE\s*$|_PCT\s*$|_PERCENT\s*$|_PRICE\s*$|_COST\s*$|_QUANTITY\s*$/i.test(nameToCheck)) return 'NUMERIC';
        if (/_DATETIME\s*$|_TIMESTAMP\s*$|_TS\s*$|_AT\s*$|_CREATED\s*$|_UPDATED\s*$|_MODIFIED\s*$/i.test(nameToCheck)) return 'TIMESTAMP';
        if (/_DATE\s*$|_DT\s*$/i.test(nameToCheck)) return 'DATE';
        if (/^IS_|_FLAG\s*$|_BOOL\s*$|_IND\s*$|_INDICATOR\s*$/i.test(nameToCheck)) return 'BOOLEAN';
        if (/_NAME\s*$|_DESC\s*$|_DESCRIPTION\s*$|_LABEL\s*$|_TEXT\s*$|_COMMENT\s*$|_STATUS\s*$|_TYPE\s*$|_CODE\s*$|_CATEGORY\s*$|_EMAIL\s*$|_URL\s*$|_PATH\s*$|_USER\s*$/i.test(nameToCheck)) return 'VARCHAR';

        // Fallback
        return 'VARCHAR';
    },

    // Normalize SQL type aliases to common standard types (database-agnostic)
    normalizeSQLType(raw) {
        const t = raw.toUpperCase().replace(/\s*\([^)]*\)/, '').trim();
        const map = {
            // Numeric
            'INT': 'INTEGER', 'INTEGER': 'INTEGER', 'BIGINT': 'BIGINT', 'SMALLINT': 'SMALLINT', 'TINYINT': 'TINYINT',
            'MEDIUMINT': 'INTEGER', 'INT2': 'SMALLINT', 'INT4': 'INTEGER', 'INT8': 'BIGINT', 'INT64': 'BIGINT',
            'FLOAT': 'FLOAT', 'FLOAT4': 'FLOAT', 'FLOAT8': 'DOUBLE', 'DOUBLE': 'DOUBLE', 'DOUBLE PRECISION': 'DOUBLE', 'REAL': 'FLOAT',
            'DECIMAL': 'DECIMAL', 'NUMERIC': 'NUMERIC', 'NUMBER': 'NUMERIC', 'MONEY': 'DECIMAL', 'SMALLMONEY': 'DECIMAL',
            // String
            'VARCHAR': 'VARCHAR', 'NVARCHAR': 'VARCHAR', 'VARCHAR2': 'VARCHAR', 'STRING': 'VARCHAR',
            'TEXT': 'TEXT', 'NTEXT': 'TEXT', 'MEDIUMTEXT': 'TEXT', 'LONGTEXT': 'TEXT', 'TINYTEXT': 'TEXT', 'CLOB': 'TEXT',
            'CHAR': 'CHAR', 'NCHAR': 'CHAR', 'CHARACTER': 'CHAR', 'BPCHAR': 'CHAR',
            // Boolean
            'BOOLEAN': 'BOOLEAN', 'BOOL': 'BOOLEAN', 'BIT': 'BOOLEAN',
            // Date/Time
            'DATE': 'DATE',
            'DATETIME': 'TIMESTAMP', 'DATETIME2': 'TIMESTAMP', 'SMALLDATETIME': 'TIMESTAMP',
            'TIMESTAMP': 'TIMESTAMP', 'TIMESTAMP_NTZ': 'TIMESTAMP', 'TIMESTAMP_LTZ': 'TIMESTAMP', 'TIMESTAMP_TZ': 'TIMESTAMP',
            'TIMESTAMPTZ': 'TIMESTAMP', 'TIMESTAMPNTZ': 'TIMESTAMP', 'TIMESTAMP WITHOUT TIME ZONE': 'TIMESTAMP', 'TIMESTAMP WITH TIME ZONE': 'TIMESTAMP',
            'TIME': 'TIME', 'TIMETZ': 'TIME',
            // Binary
            'BINARY': 'BINARY', 'VARBINARY': 'BINARY', 'BLOB': 'BLOB', 'BYTEA': 'BINARY',
            'LONGBLOB': 'BLOB', 'MEDIUMBLOB': 'BLOB', 'TINYBLOB': 'BLOB', 'IMAGE': 'BLOB',
            // Semi-structured
            'JSON': 'JSON', 'JSONB': 'JSON', 'VARIANT': 'VARIANT', 'OBJECT': 'OBJECT', 'ARRAY': 'ARRAY',
            'MAP': 'MAP', 'STRUCT': 'STRUCT', 'RECORD': 'RECORD',
            // Spatial
            'GEOGRAPHY': 'GEOGRAPHY', 'GEOMETRY': 'GEOMETRY', 'POINT': 'GEOMETRY',
            // Other
            'UUID': 'UUID', 'UNIQUEIDENTIFIER': 'UUID', 'SERIAL': 'INTEGER', 'BIGSERIAL': 'BIGINT',
            'XML': 'XML', 'ENUM': 'ENUM', 'SET': 'SET', 'INTERVAL': 'INTERVAL', 'INET': 'VARCHAR', 'CIDR': 'VARCHAR', 'MACADDR': 'VARCHAR'
        };
        return map[t] || t;
    },

    // Split SELECT columns respecting nested parentheses
    splitSelectColumns(clause) {
        const parts = [];
        let depth = 0, current = '';
        for (const ch of clause) {
            if (ch === '(') { depth++; current += ch; }
            else if (ch === ')') { depth--; current += ch; }
            else if (ch === ',' && depth === 0) { parts.push(current); current = ''; }
            else { current += ch; }
        }
        if (current.trim()) parts.push(current);
        return parts;
    },

    // Extract tables/columns from a full SQL query file (CTEs, SELECT, INSERT/MERGE targets)
    extractFromQueryFile(content, filename) {
        const tables = [];
        const seen = new Set();

        // CTEs are intermediate/temporary — skip them, only extract final outputs and targets

        // Extract final SELECT (the main output) — look for the last SELECT...FROM that isn't in a CTE
        const finalSelects = content.match(/(?:^|\)\s*)\s*SELECT\s+([\s\S]*?)\s+FROM\s/gi);
        if (finalSelects && finalSelects.length > 0) {
            const lastSelect = finalSelects[finalSelects.length - 1];
            const cols = this.extractColumnsFromSelect(lastSelect);
            if (cols.length > 0) {
                const baseName = filename.replace(/\.\w+$/, '').replace(/.*\//, '').toUpperCase();
                if (!seen.has(baseName)) {
                    seen.add(baseName);
                    tables.push({ name: baseName + '_OUTPUT', description: 'Final query output', columns: cols, source: filename });
                }
            }
        }

        // Extract INSERT INTO / MERGE INTO target tables with column lists
        let match;
        const insertRegex = /(?:INSERT\s+(?:INTO|OVERWRITE\s+INTO)\s+|MERGE\s+INTO\s+)[`"']?(\w+(?:\.\w+)*)[`"']?\s*\(([^)]+)\)/gi;
        while ((match = insertRegex.exec(content)) !== null) {
            const tableName = match[1].replace(/.*\./, '').toUpperCase();
            if (seen.has(tableName)) continue;
            seen.add(tableName);
            const colNames = match[2].split(',').map(c => c.trim().replace(/[`"']/g, '').toUpperCase()).filter(Boolean);
            const cols = colNames.map(name => ({
                name, type: this.inferSQLType(name, name), length: '', pk: false, nullable: true, unique: false,
                indexed: false, autoIncrement: false, defaultVal: '', fk: '', description: '', examples: ''
            }));
            if (cols.length > 0) {
                tables.push({ name: tableName, description: 'Target table', columns: cols, source: filename });
            }
        }

        return tables;
    },

    parseSQLColumns(body) {
        const columns = [];
        const lines = body.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('--'));
        const pkCols = [];

        // Find composite PRIMARY KEY
        const pkMatch = body.match(/PRIMARY\s+KEY\s*\(([^)]+)\)/i);
        if (pkMatch) pkMatch[1].split(',').forEach(c => pkCols.push(c.trim().replace(/[`"']/g, '')));

        for (const line of lines) {
            // Skip constraints
            if (/^\s*(PRIMARY|UNIQUE|INDEX|KEY|CONSTRAINT|CHECK|FOREIGN)\s/i.test(line)) continue;
            const colMatch = line.match(/^[`"']?(\w+)[`"']?\s+(\w+)(\([^)]*\))?\s*(.*?)(?:,\s*)?$/i);
            if (!colMatch) continue;

            const name = colMatch[1];
            const type = colMatch[2].toUpperCase();
            const length = colMatch[3] ? colMatch[3].replace(/[()]/g, '') : '';
            const rest = colMatch[4] || '';
            const restUp = rest.toUpperCase();

            columns.push({
                name,
                type,
                length,
                pk: pkCols.includes(name) || /PRIMARY\s+KEY/i.test(rest),
                nullable: !/NOT\s+NULL/i.test(rest),
                unique: /UNIQUE/i.test(rest),
                indexed: false,
                autoIncrement: /AUTO_INCREMENT|SERIAL|GENERATED|IDENTITY/i.test(rest),
                defaultVal: this.extractDefault(rest),
                fk: this.extractFK(rest),
                description: this.extractComment(rest),
                examples: ''
            });
        }
        return columns;
    },

    extractDefault(str) {
        const m = str.match(/DEFAULT\s+('(?:[^']*)'|[^\s,]+)/i);
        return m ? m[1].replace(/'/g, '') : '';
    },

    extractFK(str) {
        const m = str.match(/REFERENCES\s+[`"']?(\w+(?:\.\w+)?)[`"']?\s*\(\s*[`"']?(\w+)[`"']?\s*\)/i);
        return m ? `${m[1]}.${m[2]}` : '';
    },

    extractComment(str) {
        const m = str.match(/COMMENT\s+'([^']*)'/i);
        return m ? m[1] : '';
    },

    // --- Prisma Parser ---
    parsePrisma(content, filename) {
        const tables = [];
        const modelRegex = /model\s+(\w+)\s*\{([\s\S]*?)\}/g;
        let match;
        while ((match = modelRegex.exec(content)) !== null) {
            const name = match[1];
            const body = match[2];
            const columns = [];
            const lines = body.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//') && !l.startsWith('@@'));

            for (const line of lines) {
                const colMatch = line.match(/^(\w+)\s+(\w+)(\?)?(\[\])?\s*(.*)/);
                if (!colMatch) continue;
                const colName = colMatch[1];
                const colType = colMatch[2];
                const optional = !!colMatch[3];
                const attrs = colMatch[5] || '';

                if (['model', 'enum'].includes(colType)) continue;

                columns.push({
                    name: colName,
                    type: this.prismaTypeMap(colType),
                    length: '',
                    pk: attrs.includes('@id'),
                    nullable: optional,
                    unique: attrs.includes('@unique'),
                    indexed: false,
                    autoIncrement: attrs.includes('autoincrement'),
                    defaultVal: this.extractPrismaDefault(attrs),
                    fk: attrs.includes('@relation') ? this.extractPrismaRelation(attrs) : '',
                    description: '',
                    examples: ''
                });
            }
            tables.push({ name, description: '', columns, source: filename });
        }
        return tables;
    },

    prismaTypeMap(t) {
        const map = { String: 'VARCHAR', Int: 'INTEGER', BigInt: 'BIGINT', Float: 'FLOAT', Decimal: 'DECIMAL', Boolean: 'BOOLEAN', DateTime: 'TIMESTAMP', Json: 'JSON', Bytes: 'BLOB' };
        return map[t] || t.toUpperCase();
    },

    extractPrismaDefault(attrs) {
        const m = attrs.match(/@default\(([^)]+)\)/);
        return m ? m[1] : '';
    },

    extractPrismaRelation(attrs) {
        const m = attrs.match(/@relation\(.*?references:\s*\[(\w+)\]/);
        return m ? m[1] : '(relation)';
    },

    // --- SQLAlchemy / Flask Parser ---
    parseSQLAlchemy(content, filename) {
        const tables = [];
        const classRegex = /class\s+(\w+)\s*\([^)]*\)\s*:([\s\S]*?)(?=\nclass\s|\n[^\s]|\Z)/g;
        let match;
        while ((match = classRegex.exec(content)) !== null) {
            const name = match[1];
            const body = match[2];
            if (!body.includes('Column(') && !body.includes('column(')) continue;

            const columns = [];
            const colRegex = /(\w+)\s*=\s*(?:db\.)?(?:mapped_)?[Cc]olumn\(([^)]*(?:\([^)]*\))*[^)]*)\)/g;
            let cm;
            while ((cm = colRegex.exec(body)) !== null) {
                const colName = cm[1];
                const args = cm[2];
                columns.push({
                    name: colName,
                    type: this.extractSAType(args),
                    length: this.extractSALength(args),
                    pk: /primary_key\s*=\s*True/i.test(args),
                    nullable: !/nullable\s*=\s*False/i.test(args),
                    unique: /unique\s*=\s*True/i.test(args),
                    indexed: /index\s*=\s*True/i.test(args),
                    autoIncrement: /autoincrement\s*=\s*True/i.test(args),
                    defaultVal: this.extractSADefault(args),
                    fk: this.extractSAFK(args, body),
                    description: '',
                    examples: ''
                });
            }
            if (columns.length > 0) {
                const tableNameAttr = body.match(/__tablename__\s*=\s*['"](\w+)['"]/);
                tables.push({ name: tableNameAttr ? tableNameAttr[1] : name, description: '', columns, source: filename });
            }
        }
        return tables;
    },

    extractSAType(args) {
        const m = args.match(/^[^,]*?(\w+)/);
        if (!m) return 'VARCHAR';
        const t = m[1];
        const map = { String: 'VARCHAR', Integer: 'INTEGER', BigInteger: 'BIGINT', Float: 'FLOAT', Numeric: 'DECIMAL', Boolean: 'BOOLEAN', DateTime: 'DATETIME', Date: 'DATE', Time: 'TIME', Text: 'TEXT', JSON: 'JSON', LargeBinary: 'BLOB' };
        return map[t] || t.toUpperCase();
    },

    extractSALength(args) {
        const m = args.match(/(?:String|VARCHAR)\s*\(\s*(\d+)/i);
        return m ? m[1] : '';
    },

    extractSADefault(args) {
        const m = args.match(/(?:server_)?default\s*=\s*['"]?([^'",)]+)/i);
        return m ? m[1] : '';
    },

    extractSAFK(args, body) {
        const m = args.match(/ForeignKey\s*\(\s*['"]([^'"]+)['"]/);
        return m ? m[1] : '';
    },

    // --- Django Migration Parser ---
    parseDjangoMigration(content, filename) {
        const tables = [];
        const createRegex = /migrations\.CreateModel\s*\(\s*name\s*=\s*['"](\w+)['"]\s*,\s*fields\s*=\s*\[([\s\S]*?)\]\s*,/g;
        let match;
        while ((match = createRegex.exec(content)) !== null) {
            const name = match[1];
            const fieldsBlock = match[2];
            const columns = [];
            const fieldRegex = /\(\s*['"](\w+)['"]\s*,\s*models\.\w+\(([^)]*)\)\s*\)/g;
            let fm;
            while ((fm = fieldRegex.exec(fieldsBlock)) !== null) {
                columns.push({
                    name: fm[1], type: 'VARCHAR', length: '', pk: fm[1] === 'id',
                    nullable: /null\s*=\s*True/i.test(fm[2]), unique: /unique\s*=\s*True/i.test(fm[2]),
                    indexed: false, autoIncrement: fm[1] === 'id', defaultVal: '', fk: '', description: '', examples: ''
                });
            }
            tables.push({ name, description: '', columns, source: filename });
        }
        return tables;
    },

    // --- Rails Migration Parser ---
    parseRailsMigration(content, filename) {
        const tables = [];
        const tableRegex = /create_table\s+[:"'](\w+)['"]?\s*(?:,\s*[^|]*?)?\s*do\s*\|(\w+)\|([\s\S]*?)end/g;
        let match;
        while ((match = tableRegex.exec(content)) !== null) {
            const name = match[1];
            const t = match[2];
            const body = match[3];
            const columns = [];
            const colRegex = new RegExp(`${t}\\.(\\w+)\\s+[:"'](\\w+)['"]?`, 'g');
            let cm;
            while ((cm = colRegex.exec(body)) !== null) {
                const railsType = cm[1];
                const map = { string: 'VARCHAR', text: 'TEXT', integer: 'INTEGER', bigint: 'BIGINT', float: 'FLOAT', decimal: 'DECIMAL', boolean: 'BOOLEAN', date: 'DATE', datetime: 'DATETIME', timestamp: 'TIMESTAMP', binary: 'BLOB', json: 'JSON', jsonb: 'JSONB' };
                columns.push({
                    name: cm[2], type: map[railsType] || railsType.toUpperCase(), length: '',
                    pk: false, nullable: true, unique: false, indexed: false, autoIncrement: false,
                    defaultVal: '', fk: '', description: '', examples: ''
                });
            }
            tables.push({ name, description: '', columns, source: filename });
        }
        return tables;
    },

    // --- TypeORM Parser ---
    parseTypeORM(content, filename) {
        const tables = [];
        const classRegex = /@Entity\s*\([^)]*\)\s*(?:export\s+)?class\s+(\w+)\s*(?:extends\s+\w+\s*)?\{([\s\S]*?)\n\}/g;
        let match;
        while ((match = classRegex.exec(content)) !== null) {
            const name = match[1];
            const body = match[2];
            const columns = [];
            const colRegex = /@(?:PrimaryGeneratedColumn|PrimaryColumn|Column|CreateDateColumn|UpdateDateColumn|DeleteDateColumn)\s*\(([^)]*)\)\s*(\w+)\s*[?!]?\s*:\s*(\w+)/g;
            let cm;
            while ((cm = colRegex.exec(body)) !== null) {
                const decorator = cm[0];
                const tsType = cm[3];
                const map = { string: 'VARCHAR', number: 'INTEGER', boolean: 'BOOLEAN', Date: 'TIMESTAMP' };
                columns.push({
                    name: cm[2], type: map[tsType] || tsType.toUpperCase(), length: '',
                    pk: decorator.includes('Primary'), nullable: /nullable:\s*true/i.test(cm[1]),
                    unique: /unique:\s*true/i.test(cm[1]), indexed: false,
                    autoIncrement: decorator.includes('Generated'), defaultVal: '', fk: '', description: '', examples: ''
                });
            }
            if (columns.length > 0) tables.push({ name, description: '', columns, source: filename });
        }
        return tables;
    },

    // --- Sequelize Parser ---
    parseSequelize(content, filename) {
        const tables = [];
        const defRegex = /(?:sequelize|queryInterface)\.(?:define|createTable)\s*\(\s*['"](\w+)['"]\s*,\s*\{([\s\S]*?)\}\s*[,)]/g;
        let match;
        while ((match = defRegex.exec(content)) !== null) {
            const name = match[1];
            const body = match[2];
            const columns = [];
            const colRegex = /(\w+)\s*:\s*\{([^}]+)\}/g;
            let cm;
            while ((cm = colRegex.exec(body)) !== null) {
                const attrs = cm[2];
                columns.push({
                    name: cm[1], type: this.extractSeqType(attrs), length: '',
                    pk: /primaryKey:\s*true/i.test(attrs), nullable: /allowNull:\s*true/i.test(attrs),
                    unique: /unique:\s*true/i.test(attrs), indexed: false,
                    autoIncrement: /autoIncrement:\s*true/i.test(attrs), defaultVal: '', fk: '', description: '', examples: ''
                });
            }
            if (columns.length > 0) tables.push({ name, description: '', columns, source: filename });
        }
        return tables;
    },

    extractSeqType(attrs) {
        const m = attrs.match(/type:\s*(?:DataTypes|Sequelize)\.(\w+)/i);
        if (!m) return 'VARCHAR';
        const map = { STRING: 'VARCHAR', TEXT: 'TEXT', INTEGER: 'INTEGER', BIGINT: 'BIGINT', FLOAT: 'FLOAT', DOUBLE: 'DOUBLE', DECIMAL: 'DECIMAL', BOOLEAN: 'BOOLEAN', DATE: 'DATE', DATEONLY: 'DATE', JSON: 'JSON', JSONB: 'JSONB', UUID: 'UUID', BLOB: 'BLOB' };
        return map[m[1].toUpperCase()] || m[1].toUpperCase();
    },

    // --- JSON Schema / OpenAPI Parser ---
    parseJSONSchema(content, filename) {
        try {
            const data = JSON.parse(content);
            if (data.definitions) return this.extractJSONSchemaDefs(data.definitions, filename);
            if (data.components && data.components.schemas) return this.extractJSONSchemaDefs(data.components.schemas, filename);
            if (data.properties) return [this.jsonSchemaToTable(filename.replace(/\.\w+$/, ''), data, filename)];
            return [];
        } catch { return []; }
    },

    extractJSONSchemaDefs(defs, filename) {
        return Object.entries(defs).map(([name, schema]) => this.jsonSchemaToTable(name, schema, filename)).filter(t => t.columns.length > 0);
    },

    jsonSchemaToTable(name, schema, filename) {
        const columns = [];
        const props = schema.properties || {};
        const required = schema.required || [];
        for (const [colName, colDef] of Object.entries(props)) {
            const typeMap = { string: 'VARCHAR', integer: 'INTEGER', number: 'FLOAT', boolean: 'BOOLEAN', array: 'ARRAY', object: 'JSON' };
            columns.push({
                name: colName, type: typeMap[colDef.type] || 'VARCHAR', length: colDef.maxLength || '',
                pk: colName === 'id', nullable: !required.includes(colName), unique: false, indexed: false,
                autoIncrement: false, defaultVal: colDef.default !== undefined ? String(colDef.default) : '',
                fk: '', description: colDef.description || '', examples: colDef.example ? String(colDef.example) : ''
            });
        }
        return { name, description: schema.description || '', columns, source: filename };
    }
};
