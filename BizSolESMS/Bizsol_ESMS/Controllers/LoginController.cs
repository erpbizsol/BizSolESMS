using Microsoft.AspNetCore.Mvc;
using System.Data.SqlClient;
using System.Data;
using Grpc.Core;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Web;
using Bizsol_ESMS.Models;
using MySql.Data.MySqlClient;
using static System.Runtime.InteropServices.JavaScript.JSType;
using System.Xml.Linq;

namespace Bizsol_ESMS.Controllers
{
    public class LoginController : Controller
    {
        private readonly IConfiguration _configuration;
        private readonly IConfiguration _configurations;

        public LoginController(IConfiguration configuration)
        {
            _configuration = configuration;
            _configurations = configuration;
        }
        public IActionResult Login()
        {
            return View();

        }

        //[HttpPost]
        //public IActionResult ValidateCompanyCode([FromBody] BizSolERPLoginDetails model)
        //{
        //    if (string.IsNullOrEmpty(model.CompanyCode))
        //    {             
        //        return Json(new { success = false, message = "Company code is required!" });
        //    }

        //    string connectionString = _configuration.GetConnectionString("DefaultConnectionSQL");
        //    string connectionMYSqlString = _configuration.GetConnectionString("DefaultConnectionMYSQL");
        //    using (var connection = new SqlConnection(connectionString))
        //    {
        //        connection.Open();
        //        string query = "SELECT * FROM BizSolESMSLoginDetails WHERE CompanyCode = @CompanyCode";
        //        using (var command = new SqlCommand(query, connection))
        //        {
        //            command.Parameters.AddWithValue("@CompanyCode", model.CompanyCode);
        //            int count = Convert.ToInt32(command.ExecuteScalar());
        //            SqlDataReader dr = command.ExecuteReader();

        //            if (count > 0)
        //            {

        //                if (dr.HasRows)
        //                {
        //                    if (dr.Read())
        //                    {
        //                        connectionMYSqlString = connectionMYSqlString.Replace("IPMySql", dr["sqladdress"].ToString());
        //                        connectionMYSqlString = connectionMYSqlString.Replace("MySqlPort", dr["MySqlPort"].ToString());
        //                        connectionMYSqlString = connectionMYSqlString.Replace("MySqlDatabase", dr["LoginDatabase"].ToString());
        //                        connectionMYSqlString = connectionMYSqlString.Replace("MySqlUser", dr["userid"].ToString());
        //                        connectionMYSqlString = connectionMYSqlString.Replace("MySqlPassword", dr["pwd"].ToString());
        //                        HttpContext.Session.SetString("EsmsCompanyName", dr["CompanyName"].ToString());
        //                        HttpContext.Session.SetString("ConnectionString", connectionMYSqlString);
        //                        CookieOptions options = new CookieOptions
        //                        {
                                    
        //                            Expires = DateTime.UtcNow.AddMinutes(60 * 60 * 1000),
        //                            HttpOnly = false,
        //                            Secure = true,
        //                            SameSite = Microsoft.AspNetCore.Http.SameSiteMode.Strict
        //                        };
        //                        Response.Cookies.Append("CompanyCode", model.CompanyCode, options);
        //                        ViewBag.CompanyLogin = true;
        //                        ViewBag.IsValidCompanyCode = false;
        //                        return Json(new { success = true, message = "Company code is valid.", model.CompanyCode });
        //                    }
        //                }
        //                dr.Close();
        //            }
        //            connection.Close();
        //            Response.Cookies.Delete("CompanyCode"); 
        //        }
                
        //        return Json(new { success = false, message = "Invalid company code!" });
        //    }
        //}

        [HttpPost]
        public IActionResult Authenticate([FromBody] LoginModel model)
        {
            if (string.IsNullOrEmpty(model.UserID) || string.IsNullOrEmpty(model.Password))
            {
                return Json(new { success = false, message = "All fields are required!" });
            }
            string connectionString = HttpContext.Session.GetString("ConnectionString");
            using (var connections = new MySqlConnection(connectionString))
            {

                connections.Open();
                string query = "SELECT usermaster.Code, UserID, UserName, Password, UserType, GroupMaster_Code, Status,ShowClientInProductionReport, FixedParameter_Code, CreatedBy, CreateDate,UpdatedBy, UpdateDate, ChangePasswordForNextLogIn, ShowRatesInQuotation,\r\nUserImage, UserMobileNo,DesignationMaster_Code, UserLocation, LoginAllowFromSystem,OTPApplicable, InActiveDate, NoOfSessionAllowed, IsBizSolUser, EmailID, DefaultPage, usermodulemaster.FormToOpen FROM usermaster\r\nLEFT JOIN UserModuleMaster ON usermodulemaster.Code=usermaster.DefaultPage WHERE UserID=@UserID And Status='Y' LIMIT 1";
                using (var command = new MySqlCommand(query, connections))
                {
                    command.Parameters.AddWithValue("@UserID", model.UserID.Trim());
                    using (var reader = command.ExecuteReader())
                    {
                        if (reader.HasRows)
                        {
                            
                            while (reader.Read())
                            {
                                var UserMaster_Code = reader["Code"].ToString();
                                var UserID = reader["UserID"].ToString();
                                var UserType = reader["UserType"].ToString();
                                var UserName = reader["UserName"].ToString();
                                var DefaultPage = reader["DefaultPage"].ToString();
                                var FormToOpen = reader["FormToOpen"].ToString();
                                var Data=CommonFunction.DecryptPasswordAsync(reader["Password"].ToString());
                                if (Data.Result == model.Password)
                                {
                                    HttpContext.Session.SetString("UserMaster_Code", UserMaster_Code);
                                    HttpContext.Session.SetString("UserID", UserID);
                                    HttpContext.Session.SetString("UserName", UserName);
                                    HttpContext.Session.SetString("UserType", UserType);
                                    HttpContext.Session.SetString("DefaultPage", DefaultPage);
                                    HttpContext.Session.SetString("FormToOpen", FormToOpen);
                                    ViewBag.AppBaseURL = _configuration["AppBaseURL"];
                                    ViewBag.AppBaseURLMenu = _configuration["AppBaseURLMenu"];
                                    return Ok(new { success = true, message = "Login successful!", userType = UserType });
                                }
                            }
                        }
                    }
                }
                connections.Close();
            }

            return Json(new { success = false, message = "Invalid credentials!" });
        }

        [HttpGet]
        public IActionResult GetIsActiveUser()
        {
            try
            {
                string connectionString = HttpContext.Session.GetString("ConnectionString");
                string userMasterCode = HttpContext.Session.GetString("UserMaster_Code");
                
                if (string.IsNullOrEmpty(connectionString))
                {
                    return Json(new { success = false, message = "Session expired. Please login again." });
                }

                using (var connection = new MySqlConnection(connectionString))
                {
                    connection.Open();
                    string procedureName = "USP_CheckUserIsActive";
                    using (var command = new MySqlCommand($"CALL {procedureName}(@p_Mode, @p_Code, @p_IsActive, @p_IPAddress)", connection))
                    {
                        command.CommandType = CommandType.Text;
                        command.Parameters.AddWithValue("@p_Mode", "COUNT");
                        command.Parameters.AddWithValue("@p_Code", string.IsNullOrEmpty(userMasterCode) ? 0 : Convert.ToInt32(userMasterCode));
                        command.Parameters.AddWithValue("@p_IsActive", "Y");
                        command.Parameters.AddWithValue("@p_IPAddress", "");
                        
                        using (var reader = command.ExecuteReader())
                        {
                            if (reader.HasRows && reader.Read())
                            {
                                var result = new
                                {
                                    status = reader["Status"]?.ToString() ?? "N",
                                    count = reader["Count"] != DBNull.Value ? Convert.ToInt32(reader["Count"]) : 0,
                                    msg = reader["Msg"]?.ToString() ?? ""
                                };
                                return Json(new[] { result });
                            }
                        }
                    }
                    connection.Close();
                }
                return Json(new[] { new { status = "Y", count = 0, msg = "" } });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = "Error fetching active user limit: " + ex.Message });
            }
        }

        [HttpGet]
        public IActionResult GetUsersWithEmptyIsActive()
        {
            try
            {
                string connectionString = HttpContext.Session.GetString("ConnectionString");
                
                if (string.IsNullOrEmpty(connectionString))
                {
                    return Json(new { success = false, message = "Session expired. Please login again." });
                }

                using (var connection = new MySqlConnection(connectionString))
                {
                    connection.Open();
                    string procedureName = "USP_CheckUserIsActive";
                    using (var command = new MySqlCommand($"CALL {procedureName}(@p_Mode,@p_Code,@p_IsActive,@p_IPAddress)", connection))
                    {
                        command.CommandType = CommandType.Text;
                        command.Parameters.AddWithValue("@p_Mode", "GETUSERS");
                        command.Parameters.AddWithValue("@p_Code", 0);
                        command.Parameters.AddWithValue("@p_IsActive", "Y");
                        command.Parameters.AddWithValue("@p_IPAddress", "");

                        using (var reader = command.ExecuteReader())
                        {
                            var users = new List<object>();
                            while (reader.Read())
                            {
                                users.Add(new
                                {
                                    code = reader["Code"] != DBNull.Value ? Convert.ToInt32(reader["Code"]) : 0,
                                    userID = reader["UserID"]?.ToString() ?? "",
                                    userName = reader["UserName"]?.ToString() ?? "",
                                    userMobileNo = reader["UserMobileNo"]?.ToString() ?? "",
                                    emailID = reader["EmailID"]?.ToString() ?? ""
                                });
                            }
                            return Json(users);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = "Error fetching users: " + ex.Message });
            }
        }
        [HttpGet]
        public IActionResult UpdateUserMasterField(int UserMaster_Code)
        {
            try
            {
                string connectionString = HttpContext.Session.GetString("ConnectionString");
                
                if (string.IsNullOrEmpty(connectionString))
                {
                    return Json(new { success = false, message = "Session expired. Please login again." });
                }

                using (var connection = new MySqlConnection(connectionString))
                {
                    connection.Open();
                    string procedureName = "USP_CheckUserIsActive";
                    using (var command = new MySqlCommand($"CALL {procedureName}(@p_Mode, @p_Code, @p_IsActive, @p_IPAddress)", connection))
                    {
                        command.CommandType = CommandType.Text;
                        command.Parameters.AddWithValue("@p_Mode", "UPDATE");
                        command.Parameters.AddWithValue("@p_Code", UserMaster_Code);
                        command.Parameters.AddWithValue("@p_IsActive", "N");
                        command.Parameters.AddWithValue("@p_IPAddress", "");
                        int rowsAffected = command.ExecuteNonQuery();
                        connection.Close();

                        if (rowsAffected > 0)
                        {
                            return Json(new { success = true, message = "User status updated successfully." });
                        }
                        else
                        {
                            return Json(new { success = false, message = "Failed to update user status." });
                        }
                    }
                }
            }
            catch (MySqlException ex)
            {
                return Json(new { success = false, message = "Failed to update user status. Please try again." });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = "Error updating user status: " + ex.Message });
            }
        }
        [HttpGet]
        public IActionResult CheckUserStatus()
        {
            try
            {
                string connectionString = HttpContext.Session.GetString("ConnectionString");
                string userMasterCode = HttpContext.Session.GetString("UserMaster_Code");

                if (string.IsNullOrEmpty(connectionString))
                {
                    return Json(new { success = false, message = "Session expired. Please login again." });
                }

                using (var connection = new MySqlConnection(connectionString))
                {
                    connection.Open();
                    string procedureName = "USP_CheckUserIsActive";
                    using (var command = new MySqlCommand($"CALL {procedureName}(@p_Mode, @p_Code, @p_IsActive, @p_IPAddress)", connection))
                    {
                        command.CommandType = CommandType.Text;
                        command.Parameters.AddWithValue("@p_Mode", "Status");
                        command.Parameters.AddWithValue("@p_Code", Convert.ToInt32(userMasterCode));
                        command.Parameters.AddWithValue("@p_IsActive", "Y");
                        command.Parameters.AddWithValue("@p_IPAddress", "");

                        using (var reader = command.ExecuteReader())
                        {
                            if (reader.HasRows && reader.Read())
                            {
                                var result = new
                                {
                                    status = reader["IsActive"]?.ToString() ?? "N",
                                    code = reader["Code"]?.ToString() ?? ""
                                };
                                return Json(new[] { result });
                            }
                        }
                    }
                    connection.Close();
                }
                return Json(new[] { new { status = "Y", count = 0, msg = "" } });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = "Error fetching active user limit: " + ex.Message });
            }
        }
        public IActionResult ProofOfDelivery()
        {
            return View();
        }

        [HttpPost]
        public IActionResult SendPodOtp([FromBody] PodOtpRequest model)
        {
            if (model == null || string.IsNullOrWhiteSpace(model.Code) || string.IsNullOrWhiteSpace(model.CompanyCode))
            {
                return Json(new { success = false, message = "Code and company code are required." });
            }
            if (!int.TryParse(model.Code.Trim(), out int dispatchMasterCode))
            {
                return Json(new { success = false, message = "Invalid code." });
            }

            string mysqlConn = GetCompanyConnectionString(model.CompanyCode);
            if (string.IsNullOrEmpty(mysqlConn))
            {
                return Json(new { success = false, message = "Invalid company code or database not found." });
            }

            int otp = new Random().Next(100000, 1000000);

            try
            {
                using (var connection = new MySqlConnection(mysqlConn))
                {
                    connection.Open();
                    using (var command = new MySqlCommand("CALL USP_SendOTPForDispatchValidation(@p_Mode, @p_Code, @p_OTP,@p_UserMaster_Code)", connection))
                    {
                        command.CommandType = CommandType.Text;
                        command.Parameters.AddWithValue("@p_Mode", "Send");
                        command.Parameters.AddWithValue("@p_Code", dispatchMasterCode);
                        command.Parameters.AddWithValue("@p_OTP", otp);
                        command.Parameters.AddWithValue("@p_UserMaster_Code", 0);

                        using (var reader = command.ExecuteReader())
                        {
                            if (reader.Read())
                            {
                                string msg = reader["Msg"]?.ToString() ?? "";
                                string status = reader["Status"]?.ToString() ?? "N";
                                string otpOut = "";
                                for (int i = 0; i < reader.FieldCount; i++)
                                {
                                    if (string.Equals(reader.GetName(i), "OTP", StringComparison.OrdinalIgnoreCase))
                                    {
                                        otpOut = reader.IsDBNull(i) ? "" : reader.GetValue(i).ToString();
                                        break;
                                    }
                                }

                                bool ok = string.Equals(status, "Y", StringComparison.OrdinalIgnoreCase);
                                return Json(new { success = ok, message = msg, otp = ok ? otpOut : "" });
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ex.Message });
            }

            return Json(new { success = false, message = "No response from database." });
        }
        private string GetCompanyConnectionString(string companyCode)
        {
            if (string.IsNullOrWhiteSpace(companyCode))
            {
                return string.Empty;
            }

            string connectionString = _configuration.GetConnectionString("DefaultConnectionSQL");
            string connectionMYSqlString = _configuration.GetConnectionString("DefaultConnectionMYSQL");

            if (string.IsNullOrEmpty(connectionString) || string.IsNullOrEmpty(connectionMYSqlString))
            {
                return string.Empty;
            }

            using (var connection = new SqlConnection(connectionString))
            {
                connection.Open();
                string query = "SELECT sqladdress, LoginDatabase, userid, pwd FROM BizSolESMSLoginDetails WHERE CompanyCode = @CompanyCode";
                using (var command = new SqlCommand(query, connection))
                {
                    command.Parameters.AddWithValue("@CompanyCode", companyCode);
                    using (SqlDataReader dr = command.ExecuteReader())
                    {
                        if (dr.Read())
                        {
                            connectionMYSqlString = connectionMYSqlString.Replace("IPMySql", dr["sqladdress"]?.ToString() ?? "");
                            connectionMYSqlString = connectionMYSqlString.Replace("MySqlPort", "65448");
                            connectionMYSqlString = connectionMYSqlString.Replace("MySqlDatabase", dr["LoginDatabase"]?.ToString() ?? "");
                            connectionMYSqlString = connectionMYSqlString.Replace("MySqlUser", dr["userid"]?.ToString() ?? "");
                            connectionMYSqlString = connectionMYSqlString.Replace("MySqlPassword", dr["pwd"]?.ToString() ?? "");
                            return connectionMYSqlString;
                        }
                    }
                }
            }

            return string.Empty;
        }

        [HttpPost]
        public IActionResult ValidateCompanyCode([FromBody] BizSolERPLoginDetails model)
        {
            if (model == null || string.IsNullOrWhiteSpace(model.CompanyCode))
            {
                return Json(new { success = false, message = "Company code is required!" });
            }

            // ERP MySQL Connection
            string erpConnectionString = GetCompanyConnectionString(model.CompanyCode);

            // DMS MySQL Connection
            string dmsConnectionString = GetDocCompanyConnectionString(model.CompanyCode);

            if (string.IsNullOrEmpty(erpConnectionString))
            {
                Response.Cookies.Delete("CompanyCode");

                return Json(new { success = false, message = "Invalid company code!" });
            }

            // ERP Connection Session
            HttpContext.Session.SetString("ConnectionString", erpConnectionString);


            if (string.IsNullOrWhiteSpace(dmsConnectionString))
            {
                return Json(new
                {
                    success = false,
                    message = "DMS connection details not found!"
                });
            }

            HttpContext.Session.SetString("DocConnectionString", dmsConnectionString);
            // Company Name
            string sqlConnection = _configuration.GetConnectionString("DefaultConnectionSQL");

            using (var connection = new SqlConnection(sqlConnection))
            {
                connection.Open();

                string query = @"SELECT CompanyName FROM BizSolESMSLoginDetails
                         WHERE CompanyCode = @CompanyCode";

                using (var command = new SqlCommand(query, connection))
                {
                    command.Parameters.AddWithValue("@CompanyCode", model.CompanyCode);

                    string companyName = command.ExecuteScalar()?.ToString() ?? "";

                    HttpContext.Session.SetString("EsmsCompanyName", companyName);
                }
            }

            CookieOptions options = new CookieOptions
            {
                Expires = DateTime.UtcNow.AddHours(1),
                HttpOnly = true,
                Secure = true,
                SameSite = Microsoft.AspNetCore.Http.SameSiteMode.Strict
            };

            Response.Cookies.Append("CompanyCode", model.CompanyCode, options);

            return Json(new
            {
                success = true,
                message = "Company code is valid.",
                CompanyCode = model.CompanyCode
            });
        }

        private string GetDocCompanyConnectionString(string companyCode)
        {
            if (string.IsNullOrWhiteSpace(companyCode))
                return string.Empty;

            string sqlConnection = _configuration.GetConnectionString("DefaultConnectionSQL");
            string mySqlConnection = _configuration.GetConnectionString("DocConnectionString");

            if (string.IsNullOrWhiteSpace(mySqlConnection))
                return string.Empty;

            using (var connection = new SqlConnection(sqlConnection))
            {
                connection.Open();

                string query = @"
            SELECT DocAddress, DocSQLPort, DocLoginDatabase,
                   DocUserID, DocPassword
            FROM BizSolESMSLoginDetails
            WHERE CompanyCode = @CompanyCode";

                using (var command = new SqlCommand(query, connection))
                {
                    command.Parameters.AddWithValue("@CompanyCode", companyCode);

                    using (SqlDataReader dr = command.ExecuteReader())
                    {
                        if (dr.Read())
                        {
                            mySqlConnection = mySqlConnection.Replace(
                                "DocAddress", dr["DocAddress"]?.ToString() ?? "");

                            mySqlConnection = mySqlConnection.Replace(
                                "DocSQLPort", dr["DocSQLPort"]?.ToString() ?? "");

                            mySqlConnection = mySqlConnection.Replace(
                                "DocLoginDatabase", dr["DocLoginDatabase"]?.ToString() ?? "");

                            mySqlConnection = mySqlConnection.Replace(
                                "DocUserID", dr["DocUserID"]?.ToString() ?? "");

                            mySqlConnection = mySqlConnection.Replace(
                                "DocPassword", dr["DocPassword"]?.ToString() ?? "");

                            return mySqlConnection;
                        }
                    }
                }
            }

            return string.Empty;
        }


    }
}



