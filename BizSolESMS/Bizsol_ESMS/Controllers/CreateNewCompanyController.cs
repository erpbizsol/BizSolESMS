using System.Text.RegularExpressions;
using Bizsol_ESMS.Models;
using Microsoft.AspNetCore.Mvc;
using MySqlConnector;

namespace Bizsol_ESMS.Controllers
{
    public class CreateNewCompanyController : Controller
    {
        private readonly IConfiguration _configuration;
        private static readonly Regex IdentRegex = new(@"^[A-Za-z0-9_]{1,64}$", RegexOptions.Compiled);
        private static readonly string[] SystemDbs = { "information_schema", "mysql", "performance_schema", "sys" };

        public CreateNewCompanyController(IConfiguration configuration)
        {
            _configuration = configuration;
        }

        public IActionResult CreateNewCompany()
        {
            return View();
        }

        public class ServerDto
        {
            public string Host { get; set; } = "";
            public int Port { get; set; }
            public string User { get; set; } = "";
            public string Password { get; set; } = "";
            public string? Database { get; set; }
        }

        public class TablesDto : ServerDto
        {
            public string TemplateDatabase { get; set; } = "";
        }   

        public class ProvisionDto : ServerDto
        {
            public string CompanyName { get; set; } = "";
            public string CompanyCode { get; set; } = "";
            public string DatabaseName { get; set; } = "";
            public string TemplateDatabase { get; set; } = "";
            public string CopyMode { get; set; } = "schema"; // schema | selected | all
            public List<string> Tables { get; set; } = new();
            public string? Address { get; set; }
            public string AdminUserId { get; set; } = "";
            public string AdminUserName { get; set; } = "";
            public string AdminPassword { get; set; } = "";
            public string? AdminMobile { get; set; }
            // BizSolESMSLoginDetails optional fields
            public string? VpnSqlIpAddress { get; set; }
            public string? DocAddress { get; set; }
            public string? DocUserId { get; set; }
            public string? DocPassword { get; set; }
            public string? DocLoginDatabase { get; set; }
            public string? DocSqlPort { get; set; }
        }

        private static string BuildCs(ServerDto s, string? db = null)
        {
            var b = new MySqlConnectionStringBuilder
            {
                Server = s.Host,
                Port = (uint)s.Port,
                UserID = s.User,
                Password = s.Password,
                ConnectionTimeout = 10,
                DefaultCommandTimeout = 600,
                AllowUserVariables = true
            };
            if (!string.IsNullOrEmpty(db)) b.Database = db;
            return b.ConnectionString;
        }

        private static string Q(string ident) => "`" + ident.Replace("`", "``") + "`";

        [HttpPost]
        public async Task<IActionResult> TestConnection([FromBody] ServerDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.Host) || dto.Port < 1 || dto.Port > 65535)
                return Json(new { success = false, message = "Invalid host or port." });
            try
            {
                await using var con = new MySqlConnection(BuildCs(dto));
                await con.OpenAsync();
                var dbs = new List<string>();
                await using var cmd = new MySqlCommand("SHOW DATABASES", con);
                await using var r = await cmd.ExecuteReaderAsync();
                while (await r.ReadAsync())
                {
                    var name = r.GetString(0);
                    if (!SystemDbs.Contains(name.ToLowerInvariant())) dbs.Add(name);
                }
                return Json(new { success = true, message = "Connection successful", databases = dbs });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ex.Message });
            }
        }

        [HttpPost]
        public async Task<IActionResult> GetTables([FromBody] TablesDto dto)
        {
            if (!IdentRegex.IsMatch(dto.TemplateDatabase ?? ""))
                return Json(new { success = false, message = "Invalid template database name." });
            try
            {
                await using var con = new MySqlConnection(BuildCs(dto));
                await con.OpenAsync();
                var tables = await ListTables(con, dto.TemplateDatabase!);
                return Json(new { success = true, tables });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ex.Message });
            }
        }

        private static async Task<List<string>> ListTables(MySqlConnection con, string db)
        {
            var list = new List<string>();
            await using var cmd = new MySqlCommand(
                "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=@db AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME", con);
            cmd.Parameters.AddWithValue("@db", db);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync()) list.Add(r.GetString(0));
            return list;
        }

        private static bool IsMasterTable(string t)
        {
            var n = t.ToLowerInvariant();
            return n.Contains("master") || n.Contains("setting") || n.Contains("config");
        }

        [HttpPost]
        public async Task<IActionResult> CreateCompany([FromBody] ProvisionDto dto)
        {
            var steps = new List<object>();
            void Step(string name, string status, string msg = "") => steps.Add(new { name, status, message = msg });

            // Database name is always stored as WB_ + entered name
            var dbName = (dto.DatabaseName ?? "").Trim();
            if (!dbName.StartsWith("WB_", StringComparison.OrdinalIgnoreCase)) dbName = "WB_" + dbName;
            dto.DatabaseName = dbName;

            // 1. Validate
            if (string.IsNullOrWhiteSpace(dto.CompanyName) || string.IsNullOrWhiteSpace(dto.CompanyCode))
                return Json(new { success = false, message = "Company name and code are required.", steps });
            if (!IdentRegex.IsMatch(dto.DatabaseName ?? ""))
                return Json(new { success = false, message = "Database name may contain only letters, numbers and underscore (max 64).", steps });
            if (!IdentRegex.IsMatch(dto.TemplateDatabase ?? ""))
                return Json(new { success = false, message = "Invalid template database.", steps });
            dto.Tables ??= new List<string>();
            if (dto.Tables.Any(t => !IdentRegex.IsMatch(t)))
                return Json(new { success = false, message = "Invalid table name in selection.", steps });
            if (!new[] { "schema", "selected", "all" }.Contains(dto.CopyMode))
                return Json(new { success = false, message = "Invalid copy mode.", steps });
            if (SystemDbs.Contains(dto.DatabaseName!.ToLowerInvariant()))
                return Json(new { success = false, message = "Database name is reserved.", steps });
            if (string.IsNullOrWhiteSpace(dto.AdminUserId) || string.IsNullOrWhiteSpace(dto.AdminPassword))
                return Json(new { success = false, message = "Administrator user id and password are required.", steps });

            var warnings = new List<string>();
            try
            {
                // central server: company code must be unique
                if (await CentralCompanyExists(dto.CompanyCode.Trim()))
                    return Json(new { success = false, message = "Company code '" + dto.CompanyCode + "' already exists in BizSolESMSLoginDetails.", steps });

                await using var con = new MySqlConnection(BuildCs(dto));
                await con.OpenAsync();

                var available = await ListTables(con, dto.TemplateDatabase);
                var missing = dto.Tables.Where(t => !available.Contains(t)).ToList();
                if (missing.Count > 0)
                    return Json(new { success = false, message = "Tables not found in template: " + string.Join(", ", missing), steps });
                Step("Validate company configuration", "done");

                // 2. Create database (never overwrite)
                await using (var chk = new MySqlCommand("SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=@d", con))
                {
                    chk.Parameters.AddWithValue("@d", dto.DatabaseName);
                    if (Convert.ToInt32(await chk.ExecuteScalarAsync()) > 0)
                    {
                        Step("Create destination database", "error", "Database already exists.");
                        return Json(new { success = false, message = "Destination database '" + dto.DatabaseName + "' already exists.", steps });
                    }
                }
                await Exec(con, $"CREATE DATABASE {Q(dto.DatabaseName)} CHARACTER SET utf8mb4");
                Step("Create destination database", "done");

                // 3. Copy tables
                try
                {
                    await Exec(con, "SET FOREIGN_KEY_CHECKS=0");
                    await Exec(con, "SET SESSION sql_mode=REPLACE(@@sql_mode,'NO_ZERO_DATE','')");
                    int rowsTables = 0;
                    // ALL tables of the template get created (structure); data is copied only for checked tables
                    foreach (var t in available)
                    {
                        string createSql;
                        await using (var sc = new MySqlCommand($"SHOW CREATE TABLE {Q(dto.TemplateDatabase)}.{Q(t)}", con))
                        await using (var rd = await sc.ExecuteReaderAsync())
                        {
                            await rd.ReadAsync();
                            createSql = rd.GetString(1);
                        }
                        // make the CREATE statement target the new database
                        var idx = createSql.IndexOf('(');
                        createSql = $"CREATE TABLE {Q(dto.DatabaseName)}.{Q(t)} " + createSql.Substring(idx);
                        await Exec(con, createSql);

                        if (dto.Tables.Contains(t))
                        {
                            // Copy rows; for NOT NULL columns replace NULL with a type-safe default (avoids "Column X cannot be null")
                            var meta = await ListColumnsMeta(con, dto.DatabaseName, t);
                            var copyCols = meta.Where(c => !c.generated).ToList();
                            if (copyCols.Count > 0)
                            {
                                var destList = string.Join(",", copyCols.Select(c => Q(c.name)));
                                var selectList = string.Join(",", copyCols.Select(c =>
                                    c.nullable
                                        ? Q(c.name)
                                        : $"IFNULL({Q(c.name)},{SqlDefaultExpr(c.type)})"));
                                await Exec(con, $"INSERT INTO {Q(dto.DatabaseName)}.{Q(t)} ({destList}) SELECT {selectList} FROM {Q(dto.TemplateDatabase)}.{Q(t)}");
                            }
                            rowsTables++;
                        }
                    }
                    await Exec(con, "SET FOREIGN_KEY_CHECKS=1");

                    // views, functions, procedures, triggers
                    var extra = await CopyProgrammability(con, dto.TemplateDatabase, dto.DatabaseName, available, warnings);
                    Step("Copy database structure and selected table data", "done",
                        $"{available.Count} table(s) created, data copied for {rowsTables} selected table(s). {extra}");
                }
                catch (Exception ex)
                {
                    Step("Copy database structure and selected table data", "error", ex.Message);
                    // rollback: drop the half-created database
                    try { await Exec(con, $"DROP DATABASE {Q(dto.DatabaseName)}"); } catch { }
                    return Json(new { success = false, message = "Copy failed, database rolled back: " + ex.Message, steps });
                }

                // admin user in new database's usermaster
                try
                {
                    var msg = await CreateAdmin(con, dto, available, warnings);
                    Step("Create administrator account", msg.StartsWith("SKIPPED") ? "skipped" : "done", msg);
                }
                catch (Exception ex)
                {
                    Step("Create administrator account", "error", ex.Message);
                    return Json(new { success = false, message = "Database created but admin user failed: " + ex.Message, steps });
                }

                // central registration
                try
                {
                    await RegisterCentral(dto);
                    Step("Register company on central server", "done");
                }
                catch (Exception ex)
                {
                    Step("Register company on central server", "error", ex.Message);
                    return Json(new { success = false, message = "Database created but central registration failed: " + ex.Message, steps });
                }

                return Json(new
                {
                    success = true,
                    message = "Company '" + dto.CompanyCode + "' created with database '" + dto.DatabaseName + "'." +
                              (warnings.Count > 0 ? " Warnings: " + string.Join(" | ", warnings) : ""),
                    steps
                });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ex.Message, steps });
            }
        }

        private static readonly Regex DefinerRegex = new(@"DEFINER\s*=\s*`[^`]*`@`[^`]*`|DEFINER\s*=\s*\S+@\S+", RegexOptions.Compiled | RegexOptions.IgnoreCase);

        // Safe default when a NOT NULL column would otherwise get NULL (e.g. UpdatedBy, UpdateDate)
        private static object DefaultForType(string type) => type.ToLowerInvariant() switch
        {
            "int" or "bigint" or "smallint" or "tinyint" or "mediumint" or "year" => 0,
            "decimal" or "float" or "double" or "numeric" or "real" or "bit" => 0,
            "date" or "datetime" or "timestamp" or "time" => DateTime.Now,
            "blob" or "tinyblob" or "mediumblob" or "longblob" or "binary" or "varbinary" => Array.Empty<byte>(),
            _ => ""
        };

        private static object? CoerceNotNull(object? value, bool nullable, string type)
        {
            if (value != null && value != DBNull.Value) return value;
            return nullable ? null : DefaultForType(type);
        }

        private static string SqlDefaultExpr(string type) => type.ToLowerInvariant() switch
        {
            "int" or "bigint" or "smallint" or "tinyint" or "mediumint" or "year"
                or "decimal" or "float" or "double" or "numeric" or "real" or "bit" => "0",
            "date" or "datetime" or "timestamp" => "CURRENT_TIMESTAMP",
            "time" => "'00:00:00'",
            "blob" or "tinyblob" or "mediumblob" or "longblob" or "binary" or "varbinary" => "''",
            _ => "''"
        };

        private static async Task<List<(string name, bool nullable, string type, bool generated)>> ListColumnsMeta(MySqlConnection con, string db, string table)
        {
            var list = new List<(string, bool, string, bool)>();
            await using var cmd = new MySqlCommand(
                "SELECT COLUMN_NAME, IS_NULLABLE, DATA_TYPE, EXTRA FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@d AND TABLE_NAME=@t ORDER BY ORDINAL_POSITION", con);
            cmd.Parameters.AddWithValue("@d", db);
            cmd.Parameters.AddWithValue("@t", table);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
            {
                var extra = r.IsDBNull(3) ? "" : r.GetString(3);
                var gen = extra.Contains("VIRTUAL GENERATED", StringComparison.OrdinalIgnoreCase)
                          || extra.Contains("STORED GENERATED", StringComparison.OrdinalIgnoreCase);
                list.Add((r.GetString(0), r.GetString(1) == "YES", r.GetString(2).ToLowerInvariant(), gen));
            }
            return list;
        }

        private static async Task<List<string>> Column(MySqlConnection con, string sql, params (string, object)[] ps)
        {
            var list = new List<string>();
            await using var cmd = new MySqlCommand(sql, con);
            foreach (var (n, v) in ps) cmd.Parameters.AddWithValue(n, v);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync()) list.Add(r.GetString(0));
            return list;
        }

        private static async Task<string> ShowCreate(MySqlConnection con, string sql, int col)
        {
            await using var cmd = new MySqlCommand(sql, con);
            await using var r = await cmd.ExecuteReaderAsync();
            if (!await r.ReadAsync() || r.IsDBNull(col)) return "";
            return r.GetString(col);
        }

        private static string Retarget(string sql, string src, string dst)
        {
            sql = DefinerRegex.Replace(sql, "");
            return sql.Replace("`" + src + "`", "`" + dst + "`");
        }

        private static async Task<string> CopyProgrammability(MySqlConnection con, string src, string dst, List<string> tables, List<string> warnings)
        {
            await Exec(con, $"USE {Q(dst)}");
            await Exec(con, "SET FOREIGN_KEY_CHECKS=0");

            // Views (retry for dependency order)
            var views = await Column(con, "SELECT TABLE_NAME FROM information_schema.VIEWS WHERE TABLE_SCHEMA=@d", ("@d", src));
            var pending = new Dictionary<string, string>();
            foreach (var v in views)
            {
                var def = await ShowCreate(con, $"SHOW CREATE VIEW {Q(src)}.{Q(v)}", 1);
                if (!string.IsNullOrEmpty(def)) pending[v] = Retarget(def, src, dst);
            }
            int viewsOk = 0;
            for (int pass = 0; pass < 6 && pending.Count > 0; pass++)
            {
                foreach (var v in pending.Keys.ToList())
                {
                    try { await Exec(con, pending[v]); pending.Remove(v); viewsOk++; }
                    catch (Exception ex) { if (pass == 5) warnings.Add($"View {v}: {ex.Message}"); }
                }
            }

            // Procedures & functions
            int routinesOk = 0;
            var routines = new List<(string name, string type)>();
            await using (var cmd = new MySqlCommand("SELECT ROUTINE_NAME, ROUTINE_TYPE FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=@d", con))
            {
                cmd.Parameters.AddWithValue("@d", src);
                await using var r = await cmd.ExecuteReaderAsync();
                while (await r.ReadAsync()) routines.Add((r.GetString(0), r.GetString(1)));
            }
            foreach (var (name, type) in routines)
            {
                try
                {
                    var def = await ShowCreate(con, $"SHOW CREATE {type} {Q(src)}.{Q(name)}", 2);
                    if (string.IsNullOrEmpty(def)) { warnings.Add($"{type} {name}: definition not visible (no privilege)."); continue; }
                    await Exec(con, Retarget(def, src, dst));
                    routinesOk++;
                }
                catch (Exception ex) { warnings.Add($"{type} {name}: {ex.Message}"); }
            }

            // Triggers (only for copied tables)
            int trigOk = 0;
            var trigs = new List<(string name, string table)>();
            await using (var cmd = new MySqlCommand("SELECT TRIGGER_NAME, EVENT_OBJECT_TABLE FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=@d", con))
            {
                cmd.Parameters.AddWithValue("@d", src);
                await using var r = await cmd.ExecuteReaderAsync();
                while (await r.ReadAsync()) trigs.Add((r.GetString(0), r.GetString(1)));
            }
            foreach (var (name, table) in trigs)
            {
                if (!tables.Contains(table)) continue;
                try
                {
                    var def = await ShowCreate(con, $"SHOW CREATE TRIGGER {Q(src)}.{Q(name)}", 2);
                    if (string.IsNullOrEmpty(def)) continue;
                    await Exec(con, Retarget(def, src, dst));
                    trigOk++;
                }
                catch (Exception ex) { warnings.Add($"Trigger {name}: {ex.Message}"); }
            }

            await Exec(con, "SET FOREIGN_KEY_CHECKS=1");
            return $"Views {viewsOk}/{views.Count}, routines {routinesOk}/{routines.Count}, triggers {trigOk}.";
        }

        private static async Task<string> CreateAdmin(MySqlConnection con, ProvisionDto d, List<string> allTables, List<string> warnings)
        {
            // usermaster always exists now (all tables are created); encrypt password with CommonFunction before save
            var table = allTables.FirstOrDefault(t => t.Equals("usermaster", StringComparison.OrdinalIgnoreCase));
            if (table == null)
                return "SKIPPED: 'usermaster' table not found in template, admin user not created.";

            var encryptedPassword = await CommonFunction.EncryptPasswordAsync(d.AdminPassword ?? "");
            if (string.IsNullOrEmpty(encryptedPassword))
                return "SKIPPED: administrator password is empty after encryption.";

            // destination columns
            var cols = new List<(string name, bool nullable, bool hasDefault, bool auto, string type)>();
            await using (var cmd = new MySqlCommand(
                "SELECT COLUMN_NAME, IS_NULLABLE, COLUMN_DEFAULT, EXTRA, DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@d AND TABLE_NAME=@t ORDER BY ORDINAL_POSITION", con))
            {
                cmd.Parameters.AddWithValue("@d", d.DatabaseName);
                cmd.Parameters.AddWithValue("@t", table);
                await using var r = await cmd.ExecuteReaderAsync();
                while (await r.ReadAsync())
                {
                    var extra = r.IsDBNull(3) ? "" : r.GetString(3);
                    var isAuto = extra.Contains("auto_increment", StringComparison.OrdinalIgnoreCase)
                                 || extra.Contains("VIRTUAL GENERATED", StringComparison.OrdinalIgnoreCase)
                                 || extra.Contains("STORED GENERATED", StringComparison.OrdinalIgnoreCase);
                    cols.Add((r.GetString(0), r.GetString(1) == "YES", !r.IsDBNull(2), isAuto, r.GetString(4).ToLowerInvariant()));
                }
            }
            string? Find(string n)
            {
                var hit = cols.FirstOrDefault(c => c.name.Equals(n, StringComparison.OrdinalIgnoreCase));
                return string.IsNullOrEmpty(hit.name) ? null : hit.name;
            }

            // reference row from template (copies UserType, GroupMaster_Code, DefaultPage, flags...)
            var tmpl = new Dictionary<string, object?>(StringComparer.OrdinalIgnoreCase);
            try
            {
                await using var cmd = new MySqlCommand($"SELECT * FROM {Q(d.TemplateDatabase)}.{Q(table)} ORDER BY 1 LIMIT 1", con);
                await using var r = await cmd.ExecuteReaderAsync();
                if (await r.ReadAsync())
                    for (int i = 0; i < r.FieldCount; i++) tmpl[r.GetName(i)] = r.IsDBNull(i) ? null : r.GetValue(i);
            }
            catch (Exception ex) { warnings.Add("Template usermaster read: " + ex.Message); }
            if (tmpl.Count == 0) warnings.Add("Template usermaster has no rows; UserType/GroupMaster_Code etc. use defaults - set permissions manually.");

            // password column: "Password" or any column containing "pass" / "pwd"
            var passCol = Find("Password")
                ?? cols.Select(c => c.name).FirstOrDefault(n => n.Contains("pass", StringComparison.OrdinalIgnoreCase))
                ?? cols.Select(c => c.name).FirstOrDefault(n => n.Contains("pwd", StringComparison.OrdinalIgnoreCase));
            if (passCol == null)
            {
                warnings.Add("usermaster has no password column; password not saved.");
                return "SKIPPED: usermaster has no Password column.";
            }

            // Only set known fields; remaining NOT NULL columns get type-safe defaults (never NULL)
            var explicitVals = new Dictionary<string, object?>(StringComparer.OrdinalIgnoreCase)
            {
                ["UserID"] = d.AdminUserId.Trim(),
                ["UserName"] = d.AdminUserName.Trim(),
                [passCol] = encryptedPassword,
                ["UserMobileNo"] = d.AdminMobile ?? "",
                ["Status"] = "Y",
                ["CreateDate"] = DateTime.Now,
                ["CreatedBy"] = 0
            };

            // already exists (e.g. data copied from template)? -> update password/name
            var uid = Find("UserID");
            if (uid == null) return "SKIPPED: usermaster has no UserID column.";
            await using (var chk = new MySqlCommand($"SELECT COUNT(*) FROM {Q(d.DatabaseName)}.{Q(table)} WHERE {Q(uid)}=@u", con))
            {
                chk.Parameters.AddWithValue("@u", d.AdminUserId.Trim());
                if (Convert.ToInt32(await chk.ExecuteScalarAsync()) > 0)
                {
                    var setParts = new List<string> { $"{Q(passCol)}=@p" };
                    if (Find("UserName") != null) setParts.Add($"{Q(Find("UserName")!)}=@n");
                    if (Find("Status") != null) setParts.Add($"{Q(Find("Status")!)}='Y'");
                    if (Find("UserMobileNo") != null) setParts.Add($"{Q(Find("UserMobileNo")!)}=@m");
                    await using var up = new MySqlCommand(
                        $"UPDATE {Q(d.DatabaseName)}.{Q(table)} SET {string.Join(", ", setParts)} WHERE {Q(uid)}=@u", con);
                    up.Parameters.AddWithValue("@p", encryptedPassword);
                    up.Parameters.AddWithValue("@n", d.AdminUserName.Trim());
                    up.Parameters.AddWithValue("@m", d.AdminMobile ?? "");
                    up.Parameters.AddWithValue("@u", d.AdminUserId.Trim());
                    await up.ExecuteNonQueryAsync();
                    return "Admin user already existed in copied data; encrypted password and name updated.";
                }
            }

            var names = new List<string>();
            var vals = new List<object?>();
            foreach (var c in cols)
            {
                if (c.auto) continue;
                object? v = null;
                var have = false;
                if (explicitVals.TryGetValue(c.name, out var ev)) { v = ev; have = true; }
                else if (tmpl.TryGetValue(c.name, out var tv)) { v = tv; have = true; }
                else if (c.nullable || c.hasDefault) continue; // omit → DB default / NULL
                else { v = DefaultForType(c.type); have = true; }

                // Never send NULL into a NOT NULL column (fixes UpdatedBy / UpdateDate / etc.)
                v = CoerceNotNull(v, c.nullable, c.type);
                if (!have && v == null) continue;
                if (v == null && c.nullable)
                {
                    // skip nullable nulls so MySQL can use DEFAULT if any
                    if (c.hasDefault) continue;
                }
                names.Add(c.name);
                vals.Add(v);
            }

            // force encrypted password into insert even if column was skipped somehow
            var passIdx = names.FindIndex(n => n.Equals(passCol, StringComparison.OrdinalIgnoreCase));
            if (passIdx >= 0) vals[passIdx] = encryptedPassword;
            else { names.Add(passCol); vals.Add(encryptedPassword); }

            var sql = $"INSERT INTO {Q(d.DatabaseName)}.{Q(table)} ({string.Join(",", names.Select(Q))}) VALUES ({string.Join(",", names.Select((_, i) => "@v" + i))})";
            await using var ins = new MySqlCommand(sql, con);
            for (int i = 0; i < vals.Count; i++)
                ins.Parameters.AddWithValue("@v" + i, vals[i] ?? (object)DBNull.Value);
            await ins.ExecuteNonQueryAsync();
            return "Admin user '" + d.AdminUserId.Trim() + "' created with encrypted password.";
        }

        private System.Data.SqlClient.SqlConnection CentralCon()
            => new(_configuration.GetConnectionString("DefaultConnectionSQL"));

        private async Task<bool> CentralCompanyExists(string code)
        {
            await using var con = CentralCon();
            await con.OpenAsync();
            await using var cmd = new System.Data.SqlClient.SqlCommand("SELECT COUNT(*) FROM BizSolESMSLoginDetails WHERE CompanyCode=@c", con);
            cmd.Parameters.AddWithValue("@c", code);
            return Convert.ToInt32(await cmd.ExecuteScalarAsync()) > 0;
        }

        private async Task RegisterCentral(ProvisionDto d)
        {
            await using var con = CentralCon();
            await con.OpenAsync();

            await using var idc = new System.Data.SqlClient.SqlCommand(
                "SELECT ISNULL(COLUMNPROPERTY(OBJECT_ID('BizSolESMSLoginDetails'),'Code','IsIdentity'),0)", con);
            bool identity = Convert.ToInt32(await idc.ExecuteScalarAsync()) == 1;

            // blank (not NULL) defaults: central table columns are NOT NULL
            object Db(string? s) => string.IsNullOrWhiteSpace(s) ? "" : s.Trim();
            object DbInt(string? s) => int.TryParse(s, out var n) ? n : 0;

            var sql = (identity ? "" : "DECLARE @code INT = (SELECT ISNULL(MAX(Code),0)+1 FROM BizSolESMSLoginDetails); ") +
                "INSERT INTO BizSolESMSLoginDetails (" + (identity ? "" : "Code,") +
                "CompanyCode,CompanyName,sqladdress,userid,pwd,LoginDatabase,IsActive,MySqlPort,VpnSqlIpAddress,DocAddress,DocUserID,DocPassword,DocLoginDatabase,DocSQLPort) VALUES (" +
                (identity ? "" : "@code,") +
                "@CompanyCode,@CompanyName,@sqladdress,@userid,@pwd,@LoginDatabase,'Y',@MySqlPort,@Vpn,@DocAddress,@DocUserID,@DocPassword,@DocLoginDatabase,@DocSQLPort)";
            await using var cmd = new System.Data.SqlClient.SqlCommand(sql, con);
            cmd.Parameters.AddWithValue("@CompanyCode", d.CompanyCode.Trim());
            cmd.Parameters.AddWithValue("@CompanyName", d.CompanyName.Trim());
            cmd.Parameters.AddWithValue("@sqladdress", d.Host);
            cmd.Parameters.AddWithValue("@userid", d.User);
            cmd.Parameters.AddWithValue("@pwd", d.Password);
            cmd.Parameters.AddWithValue("@LoginDatabase", d.DatabaseName);
            cmd.Parameters.AddWithValue("@MySqlPort", d.Port);
            cmd.Parameters.AddWithValue("@Vpn", Db(d.VpnSqlIpAddress));
            cmd.Parameters.AddWithValue("@DocAddress", Db(d.DocAddress));
            cmd.Parameters.AddWithValue("@DocUserID", Db(d.DocUserId));
            cmd.Parameters.AddWithValue("@DocPassword", Db(d.DocPassword));
            cmd.Parameters.AddWithValue("@DocLoginDatabase", Db(d.DocLoginDatabase));
            cmd.Parameters.AddWithValue("@DocSQLPort", DbInt(d.DocSqlPort));
            await cmd.ExecuteNonQueryAsync();
        }

        private static async Task Exec(MySqlConnection con, string sql)
        {
            await using var cmd = new MySqlCommand(sql, con);
            await cmd.ExecuteNonQueryAsync();
        }
    }
}
