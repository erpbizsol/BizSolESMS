
using Bizsol_ESMS.Models;
using Microsoft.AspNetCore.Mvc;
using MySql.Data.MySqlClient;
using System.Data;
using System.Data.SqlClient;
using Microsoft.AspNetCore.Http;
using System;
using System.IO;
using Microsoft.AspNetCore.Hosting;
using Microsoft.VisualBasic;
using Org.BouncyCastle.Asn1.Ocsp;



namespace Bizsol_ESMS.Controllers
{
    public class ReportController : Controller
    {
        
        #region Location
        public IActionResult LocationReport()
        {
            return View();
        }
        #endregion Location

        #region TATReport
        public IActionResult TATReport()
        {
            return View();
        }
        public IActionResult TATAttachmentModal(string masterTableName, int masterTableCode, string? detailTableName = "", int detailTableCode = 0, string? mode = "all")
        {
            ViewBag.MasterTableName = masterTableName;
            ViewBag.MasterTableCode = masterTableCode;
            ViewBag.DetailTableName = detailTableName ?? "";
            ViewBag.DetailTableCode = detailTableCode;
            ViewBag.EntryNo = "";
            ViewBag.EntryDate = "";
            ViewBag.Mode = mode ?? "all";
            ViewBag.SourceDownloadFileName = "";
            return PartialView("~/Views/AttachmentControlmodal.cshtml");
        }
        #endregion TATReport

        #region StockLedger
        public IActionResult StockLedger()
        {
            return View();
        }
        #endregion StockLedger

        #region DispatchReport
        public IActionResult DispatchReport()
        {
            return View();
        }
        #endregion DispatchReport

        #region DailyReport
        public IActionResult DailyReport()
        {
            return View();
        }
        #endregion DailyReport
        
        #region StockAuditReport
        public IActionResult StockAuditReport()
        {
            return View();
        }
        #endregion StockAuditReport

        #region Test
        public IActionResult Test()
        {
            return View();
        }
        #endregion Test

        #region OutstandingReports
        public IActionResult OutstandingReport()
        {
            return View();
        }
        #endregion OutstandingReports

        #region InvoiceReport
        public IActionResult InvoiceReport()
        {
            return View();
        }
        #endregion InvoiceReport

        #region SaleLossReport
        public IActionResult SaleLossReport()
        {
            return View();
        }
        #endregion SaleLossReport

        #region MRNReport
        public IActionResult MRNReport()
        {
            return View();
        }
        #endregion MRNReport

        #region OrderReport
        public IActionResult OrderReport()
        {
            return View();
        }
        #endregion OrderReport
    }
}
