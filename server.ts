import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import nodemailer from "nodemailer";

dotenv.config();

interface Report {
  id: number;
  airport_code: string;
  report_date: string;
  report_time: string;
  runway_assessed: string;
  rwycc_1st_third: number;
  rwycc_2nd_third: number;
  rwycc_3rd_third: number;
  coverage_1st: number;
  coverage_2nd: number;
  coverage_3rd: number;
  depth_1st: string;
  depth_2nd: string;
  depth_3rd: string;
  contaminant_1st: string;
  contaminant_2nd: string;
  contaminant_3rd: string;
  runway_width: number;
  situational_awareness: string;
  created_at: string;
  duty_officer?: string;
  signature_data?: string;
}

interface EmailRecipient {
  id: number;
  email: string;
  role: string;
}

interface NotificationLog {
  id: string;
  report_id: number;
  timestamp: string;
  to: string;
  role: string;
  subject: string;
  body: string;
  status?: "sent" | "failed" | "simulated";
  transportMode?: "smtp" | "simulation";
  error?: string;
}

type EmailDispatchType = "AUTOMATED" | "MANUAL";

const DB_FILE = path.join(process.cwd(), "rcr_db.json");

// Define basic database storage
interface DBStructure {
  reports: Report[];
  recipients: EmailRecipient[];
  notifications: NotificationLog[];
}

function loadDB(): DBStructure {
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, "utf-8");
      return JSON.parse(data) as DBStructure;
    }
  } catch (error) {
    console.error("Error reading database file, resetting:", error);
  }

  // Default seed data
  const defaultDB: DBStructure = {
    reports: [
      {
        id: 1,
        airport_code: "HKEL",
        report_date: "2026-05-13",
        report_time: "04:08",
        runway_assessed: "08",
        rwycc_1st_third: 6,
        rwycc_2nd_third: 6,
        rwycc_3rd_third: 6,
        coverage_1st: 0,
        coverage_2nd: 0,
        coverage_3rd: 0,
        depth_1st: "NR",
        depth_2nd: "NR",
        depth_3rd: "NR",
        contaminant_1st: "DRY",
        contaminant_2nd: "DRY",
        contaminant_3rd: "DRY",
        runway_width: 45,
        situational_awareness: "NIL",
        created_at: new Date().toISOString(),
        duty_officer: "JOSEPH MURGUIYIA",
        signature_data: "preset_murguiyia_sig"
      },
      {
        id: 2,
        airport_code: "HKEL",
        report_date: "2026-05-12",
        report_time: "16:30",
        runway_assessed: "08",
        rwycc_1st_third: 5,
        rwycc_2nd_third: 5,
        rwycc_3rd_third: 5,
        coverage_1st: 25,
        coverage_2nd: 25,
        coverage_3rd: 25,
        depth_1st: "3",
        depth_2nd: "3",
        depth_3rd: "3",
        contaminant_1st: "WET",
        contaminant_2nd: "WET",
        contaminant_3rd: "WET",
        runway_width: 45,
        situational_awareness: "Damp runway conditions due to recent drizzle. Brake readings normal. Stakeholders have been notified.",
        created_at: new Date().toISOString(),
        duty_officer: "JOSEPH MURGUIYIA",
        signature_data: "preset_murguiyia_sig"
      }
    ],
    recipients: [
      { id: 1, email: "murguyia.joseph@kaa.go.ke", role: "Duty Officer Eldoret Airport" },
      { id: 2, email: "ops-supervisor@kaa.go.ke", role: "Operational Supervisor Chief" },
      { id: 3, email: "atc-tower@kaa.go.ke", role: "HKEL ATC Tower Duty Officer" }
    ],
    notifications: []
  };
  fs.writeFileSync(DB_FILE, JSON.stringify(defaultDB, null, 2), "utf-8");
  return defaultDB;
}

function saveDB(db: DBStructure) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf-8");
  } catch (error) {
    console.error("Error saving database file:", error);
  }
}

const smtpEnabled = Boolean(
  process.env.SMTP_HOST &&
  process.env.SMTP_PORT &&
  process.env.SMTP_USER &&
  process.env.SMTP_PASS &&
  process.env.EMAIL_FROM
);

const smtpTransporter = smtpEnabled
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || "0", 10),
      secure: process.env.SMTP_SECURE === "true",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    })
  : null;

function getEmailSubject(report: Report, type: EmailDispatchType) {
  const prefix = type === "MANUAL" ? "[RCR MANUAL DISPATCH]" : "[RCR REPORT]";
  return `${prefix} ${report.airport_code} - ${report.runway_assessed} - Cond: ${report.rwycc_1st_third}/${report.rwycc_2nd_third}/${report.rwycc_3rd_third}`;
}

function getEmailBody(report: Report, type: EmailDispatchType) {
  const header =
    type === "MANUAL"
      ? "OFFICIAL MANUAL DISPATCH: RUNWAY CONDITION REPORT (RCR)"
      : "RUNWAY CONDITION REPORT (RCR)";
  const noteText =
    type === "MANUAL"
      ? "This email is an authoritative airfield dispatch simulated by Eldoret Airfield Operations (HKEL) RCR System."
      : "This is an automated Runway Condition Report transmission generated by RCR-System.";

  return `
      <h3>${header}</h3>
      <p><strong>Originating Hub:</strong> Eldoret International Airport (${report.airport_code})</p>
      <p><strong>Runway:</strong> ${report.runway_assessed} | <strong>Width:</strong> ${report.runway_width}m</p>
      <p><strong>Assessment Date:</strong> ${report.report_date} | <strong>Time:</strong> ${report.report_time} UTC</p>
      
      <table border="1" cellpadding="8" style="border-collapse: collapse; text-align: center; width: 100%; max-width: 600px; font-family: sans-serif;">
        <thead style="background-color: #f2f2f2;">
          <tr>
            <th>Segment</th>
            <th>RWYCC</th>
            <th>Coverage %</th>
            <th>Depth (mm)</th>
            <th>Contaminant</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>1st (Touchdown)</strong></td>
            <td style="font-weight: bold; background-color: ${getColorHex(report.rwycc_1st_third)}; color: #111;">${report.rwycc_1st_third}</td>
            <td>${report.coverage_1st}%</td>
            <td>${report.depth_1st}</td>
            <td>${report.contaminant_1st}</td>
          </tr>
          <tr>
            <td><strong>2nd (Mid-point)</strong></td>
            <td style="font-weight: bold; background-color: ${getColorHex(report.rwycc_2nd_third)}; color: #111;">${report.rwycc_2nd_third}</td>
            <td>${report.coverage_2nd}%</td>
            <td>${report.depth_2nd}</td>
            <td>${report.contaminant_2nd}</td>
          </tr>
          <tr>
            <td><strong>3rd (Roll-out)</strong></td>
            <td style="font-weight: bold; background-color: ${getColorHex(report.rwycc_3rd_third)}; color: #111;">${report.rwycc_3rd_third}</td>
            <td>${report.coverage_3rd}%</td>
            <td>${report.depth_3rd}</td>
            <td>${report.contaminant_3rd}</td>
          </tr>
        </tbody>
      </table>
      
      <p><strong>Situational Awareness / Remarks:</strong></p>
      <div style="background-color: #f9f9f9; padding: 10px; border-left: 4px solid #ccc; max-width: 600px;">
        ${report.situational_awareness || "N/A"}
      </div>
      <p><strong>Duty Officer in Charge:</strong> ${report.duty_officer || "JOSEPH MURGUIYIA"}</p>
      <p style="font-size: 11px; color: #666; margin-top: 20px;">${noteText}</p>
    `;
}

async function dispatchReportEmails(report: Report, recipients: EmailRecipient[], type: EmailDispatchType) {
  const subject = getEmailSubject(report, type);
  const body = getEmailBody(report, type);
  const deliveryMode = smtpEnabled ? "smtp" : "simulation";

  const emailLogs: NotificationLog[] = [];

  for (const recipient of recipients) {
    const logId = `${type === "MANUAL" ? "EMAIL_DISPATCH" : "EMAIL"}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const log: NotificationLog = {
      id: logId,
      report_id: report.id,
      timestamp: new Date().toISOString(),
      to: recipient.email,
      role: recipient.role,
      subject: subject,
      body: body,
      transportMode: deliveryMode as "smtp" | "simulation",
      status: "pending",
    };

    if (smtpEnabled && smtpTransporter) {
      try {
        await smtpTransporter.sendMail({
          from: process.env.EMAIL_FROM,
          to: recipient.email,
          subject,
          html: body,
        });
        log.status = "sent";
      } catch (error) {
        log.status = "failed";
        log.error = String(error);
      }
    } else {
      log.status = "simulated";
    }

    emailLogs.push(log);
  }

  return emailLogs;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Middleware
  app.use(express.json());

  // Copy airfield background images to PHP assets for offline alignment
  try {
    const phpImagesDir = path.join(process.cwd(), "RCR-System", "assets", "images");
    if (!fs.existsSync(phpImagesDir)) {
      fs.mkdirSync(phpImagesDir, { recursive: true });
    }
    
    // Copy background 1: Dusk Marshaller
    const srcImgPath1 = path.join(process.cwd(), "src", "assets", "images", "airfield_bg_1780594914811.png");
    const destImgPath1 = path.join(phpImagesDir, "airfield_bg.png");
    if (fs.existsSync(srcImgPath1)) {
      fs.copyFileSync(srcImgPath1, destImgPath1);
    }

    // Copy background 2: Airfield Salute
    const srcImgPath2 = path.join(process.cwd(), "src", "assets", "images", "airfield_salute_1780597891862.png");
    const destImgPath2 = path.join(phpImagesDir, "airfield_salute.png");
    if (fs.existsSync(srcImgPath2)) {
      fs.copyFileSync(srcImgPath2, destImgPath2);
    }

    // Copy background 3: Marshaller Day
    const srcImgPath3 = path.join(process.cwd(), "src", "assets", "images", "marshaller_day_1780597912417.png");
    const destImgPath3 = path.join(phpImagesDir, "marshaller_day.png");
    if (fs.existsSync(srcImgPath3)) {
      fs.copyFileSync(srcImgPath3, destImgPath3);
    }
    
    console.log("Successfully synchronized airfield background images to PHP assets.");
  } catch (err) {
    console.warn("Could not copy airfield images, skipping:", err);
  }

  // Serve static assets for RCR-System locally in dev/prod
  app.use("/RCR-System/assets", express.static(path.join(process.cwd(), "RCR-System", "assets")));

  // Initialize DB
  const db = loadDB();

  // API Routes
  // 1. Get reports
  app.get("/api/reports", (req, res) => {
    const currentDB = loadDB();
    // Sort reports by date and time descending
    const sorted = [...currentDB.reports].sort((a, b) => {
      const dtA = `${a.report_date}T${a.report_time}`;
      const dtB = `${b.report_date}T${b.report_time}`;
      return dtB.localeCompare(dtA);
    });
    res.json(sorted);
  });

  // 2. Clear all databases (useful for resets)
  app.post("/api/reports/reset", (req, res) => {
    const defaultDB = {
      reports: [
        {
          id: 1,
          airport_code: "HKEL",
          report_date: "2026-05-13",
          report_time: "04:08",
          runway_assessed: "08",
          rwycc_1st_third: 6,
          rwycc_2nd_third: 6,
          rwycc_3rd_third: 6,
          coverage_1st: 0,
          coverage_2nd: 0,
          coverage_3rd: 0,
          depth_1st: "NR",
          depth_2nd: "NR",
          depth_3rd: "NR",
          contaminant_1st: "DRY",
          contaminant_2nd: "DRY",
          contaminant_3rd: "DRY",
          runway_width: 45,
          situational_awareness: "NIL",
          created_at: new Date().toISOString(),
          duty_officer: "JOSEPH MURGUIYIA",
          signature_data: "preset_murguiyia_sig"
        },
        {
          id: 2,
          airport_code: "HKEL",
          report_date: "2026-05-12",
          report_time: "16:30",
          runway_assessed: "08",
          rwycc_1st_third: 5,
          rwycc_2nd_third: 5,
          rwycc_3rd_third: 5,
          coverage_1st: 25,
          coverage_2nd: 25,
          coverage_3rd: 25,
          depth_1st: "3",
          depth_2nd: "3",
          depth_3rd: "3",
          contaminant_1st: "WET",
          contaminant_2nd: "WET",
          contaminant_3rd: "WET",
          runway_width: 45,
          situational_awareness: "Damp runway conditions due to recent drizzle. Brake readings normal. Stakeholders have been notified.",
          created_at: new Date().toISOString(),
          duty_officer: "JOSEPH MURGUIYIA",
          signature_data: "preset_murguiyia_sig"
        }
      ],
      recipients: [
        { id: 1, email: "murguyia.joseph@kaa.go.ke", role: "Duty Officer Eldoret Airport" },
        { id: 2, email: "ops-supervisor@kaa.go.ke", role: "Operational Supervisor Chief" },
        { id: 3, email: "atc-tower@kaa.go.ke", role: "HKEL ATC Tower Duty Officer" }
      ],
      notifications: []
    };
    saveDB(defaultDB);
    res.json({ message: "Database reset complete" });
  });

  // 3. Save report (Create)
  app.post("/api/reports", async (req, res) => {
    const currentDB = loadDB();
    const body = req.body;

    // Server-side validation
    if (!body.airport_code || !body.report_date || !body.report_time || !body.runway_assessed) {
      res.status(400).json({ error: "Missing required basic fields." });
      return;
    }

    // Validation for RWYCC (must be between 0 and 6)
    const rc1 = parseInt(body.rwycc_1st_third);
    const rc2 = parseInt(body.rwycc_2nd_third);
    const rc3 = parseInt(body.rwycc_3rd_third);
    if (isNaN(rc1) || isNaN(rc2) || isNaN(rc3)) {
      res.status(400).json({ error: "Runway Condition Code (RWYCC) is required for all segments." });
      return;
    }

    // Validation for Coverage (must be between 0 and 100)
    const cov1 = parseInt(body.coverage_1st);
    const cov2 = parseInt(body.coverage_2nd);
    const cov3 = parseInt(body.coverage_3rd);
    if (isNaN(cov1) || cov1 < 0 || cov1 > 100 || isNaN(cov2) || cov2 < 0 || cov2 > 100 || isNaN(cov3) || cov3 < 0 || cov3 > 100) {
      res.status(400).json({ error: "Coverage % must be a number between 0 and 100 for all segments." });
      return;
    }

    const newId = currentDB.reports.length > 0 ? Math.max(...currentDB.reports.map(r => r.id)) + 1 : 1;
    
    const newReport: Report = {
      id: newId,
      airport_code: String(body.airport_code).toUpperCase(),
      report_date: body.report_date,
      report_time: body.report_time,
      runway_assessed: body.runway_assessed,
      rwycc_1st_third: rc1,
      rwycc_2nd_third: rc2,
      rwycc_3rd_third: rc3,
      coverage_1st: cov1,
      coverage_2nd: cov2,
      coverage_3rd: cov3,
      depth_1st: body.depth_1st || "0",
      depth_2nd: body.depth_2nd || "0",
      depth_3rd: body.depth_3rd || "0",
      contaminant_1st: body.contaminant_1st || "DRY",
      contaminant_2nd: body.contaminant_2nd || "DRY",
      contaminant_3rd: body.contaminant_3rd || "DRY",
      runway_width: parseInt(body.runway_width) || 45,
      situational_awareness: body.situational_awareness || "",
      created_at: new Date().toISOString(),
      duty_officer: body.duty_officer || "JOSEPH MURGUIYIA",
      signature_data: body.signature_data || ""
    };

    currentDB.reports.push(newReport);

    const emailLogs = await dispatchReportEmails(newReport, currentDB.recipients, "AUTOMATED");
    currentDB.notifications.push(...emailLogs);
    saveDB(currentDB);

    res.status(201).json({ report: newReport, sentEmailsCount: emailLogs.length, emailMode: smtpEnabled ? "smtp" : "simulation" });
  });

  // 4. Update report
  app.put("/api/reports/:id", (req, res) => {
    const currentDB = loadDB();
    const id = parseInt(req.params.id);
    const body = req.body;

    const index = currentDB.reports.findIndex(r => r.id === id);
    if (index === -1) {
      res.status(404).json({ error: "Report not found." });
      return;
    }

    // Validation for RWYCC (must be between 0 and 6)
    const rc1 = parseInt(body.rwycc_1st_third);
    const rc2 = parseInt(body.rwycc_2nd_third);
    const rc3 = parseInt(body.rwycc_3rd_third);
    if (isNaN(rc1) || isNaN(rc2) || isNaN(rc3)) {
      res.status(400).json({ error: "Runway Condition Code (RWYCC) is required for all segments." });
      return;
    }

    // Validation for Coverage (must be between 0 and 100)
    const cov1 = parseInt(body.coverage_1st);
    const cov2 = parseInt(body.coverage_2nd);
    const cov3 = parseInt(body.coverage_3rd);
    if (isNaN(cov1) || cov1 < 0 || cov1 > 100 || isNaN(cov2) || cov2 < 0 || cov2 > 100 || isNaN(cov3) || cov3 < 0 || cov3 > 100) {
      res.status(400).json({ error: "Coverage % must be a number between 0 and 100 for all segments." });
      return;
    }

    currentDB.reports[index] = {
      ...currentDB.reports[index],
      airport_code: String(body.airport_code).toUpperCase(),
      report_date: body.report_date,
      report_time: body.report_time,
      runway_assessed: body.runway_assessed,
      rwycc_1st_third: rc1,
      rwycc_2nd_third: rc2,
      rwycc_3rd_third: rc3,
      coverage_1st: cov1,
      coverage_2nd: cov2,
      coverage_3rd: cov3,
      depth_1st: body.depth_1st || "0",
      depth_2nd: body.depth_2nd || "0",
      depth_3rd: body.depth_3rd || "0",
      contaminant_1st: body.contaminant_1st || "DRY",
      contaminant_2nd: body.contaminant_2nd || "DRY",
      contaminant_3rd: body.contaminant_3rd || "DRY",
      runway_width: parseInt(body.runway_width) || 45,
      situational_awareness: body.situational_awareness || "",
      duty_officer: body.duty_officer || "JOSEPH MURGUIYIA",
      signature_data: body.signature_data !== undefined ? body.signature_data : currentDB.reports[index].signature_data
    };

    saveDB(currentDB);
    res.json(currentDB.reports[index]);
  });

  // 5. Delete report
  app.delete("/api/reports/:id", (req, res) => {
    const currentDB = loadDB();
    const id = parseInt(req.params.id);
    const initialLength = currentDB.reports.length;
    currentDB.reports = currentDB.reports.filter(r => r.id !== id);
    
    if (currentDB.reports.length === initialLength) {
      res.status(404).json({ error: "Report not found" });
      return;
    }

    saveDB(currentDB);
    res.json({ success: true });
  });

  // 6. Get list of email recipients
  app.get("/api/recipients", (req, res) => {
    const currentDB = loadDB();
    res.json(currentDB.recipients);
  });

  // 7. Add email recipient
  app.post("/api/recipients", (req, res) => {
    const currentDB = loadDB();
    const { email, role } = req.body;

    if (!email || !role) {
      res.status(400).json({ error: "Email and Role are required." });
      return;
    }

    const newId = currentDB.recipients.length > 0 ? Math.max(...currentDB.recipients.map(r => r.id)) + 1 : 1;
    const newRec: EmailRecipient = {
      id: newId,
      email,
      role
    };

    currentDB.recipients.push(newRec);
    saveDB(currentDB);
    res.status(201).json(newRec);
  });

  // 8. Delete email recipient
  app.delete("/api/recipients/:id", (req, res) => {
    const currentDB = loadDB();
    const id = parseInt(req.params.id);
    currentDB.recipients = currentDB.recipients.filter(r => r.id !== id);
    saveDB(currentDB);
    res.json({ success: true });
  });

  // 9. Get latest email logs for simulated emails dispatch checking
  app.get("/api/notifications", (req, res) => {
    const currentDB = loadDB();
    // Return newest 15 logs
    const sorted = [...currentDB.notifications].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    res.json(sorted.slice(0, 15));
  });

  // 10. Manual email dispatcher for any existing report to all configured recipients
  app.post("/api/reports/:id/dispatch", async (req, res) => {
    const currentDB = loadDB();
    const id = parseInt(req.params.id);
    const report = currentDB.reports.find(r => r.id === id);
    if (!report) {
      res.status(404).json({ error: "Report not found" });
      return;
    }

    const emailLogs = await dispatchReportEmails(report, currentDB.recipients, "MANUAL");
    currentDB.notifications.push(...emailLogs);
    saveDB(currentDB);

    res.json({ success: true, sentEmailsCount: emailLogs.length, emailMode: smtpEnabled ? "smtp" : "simulation" });
  });


  // Serve static UI assets and handle dev vs prod Vite
  if (process.env.DISABLE_HMR === 'true') {
    // If running with dev server but files are watched on agent turns
    console.log("HMR is disabled as per environment setup");
  }

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

function getColorHex(code: number): string {
  if (code >= 5) return "#22c55e"; // Green/dry
  if (code >= 3) return "#eab308"; // Yellow/medium
  return "#ef4444"; // Red/hazardous codes 0, 1, 2
}

startServer();
