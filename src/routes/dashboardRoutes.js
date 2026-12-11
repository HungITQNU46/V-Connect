const express = require("express");
const dashboardController = require("../controllers/dashboardController");
const organizerController = require("../controllers/organizerController");
const paths = require("../utils/routePaths");

const admin = express.Router();
const organizer = express.Router();
const a = paths.seg.admin;
const o = paths.seg.organizer;

// Admin routes (encoded — 3 consolidated modules)
// 1. Thống kê tổng quan
admin.get("/", dashboardController.adminDashboard);
admin.get(`/${a.analytics}/${a.analyticsExport}.csv`, dashboardController.adminExportAnalyticsCsv);

// 2. Quản lý người dùng & Tổ chức (+ Duyệt hồ sơ KYC)
admin.get(`/${a.users}`, dashboardController.adminUsers);
admin.post(`/${a.users}/:id/${a.userToggle}`, dashboardController.adminToggleUserStatus);
admin.post(`/${a.users}/:id/${a.userRole}`, dashboardController.adminUpdateUserRole);
admin.post(`/${a.users}/:id/${a.userDelete}`, dashboardController.adminDeleteUser);
admin.post(`/${a.organizations}/:id/${a.orgVerify}`, dashboardController.adminUpdateOrganizationStatus);
admin.get(`/${a.kyc}`, dashboardController.adminKycPage);
admin.post(`/${a.kyc}/:id/${a.kycApprove}`, dashboardController.adminKycApprove);
admin.post(`/${a.kyc}/:id/${a.kycReject}`, dashboardController.adminKycReject);
admin.get(`/${a.kyc}/:id/${a.kycFile}/:slot`, dashboardController.adminKycFile);

// 3. Kiểm duyệt chiến dịch (Hoạt động & Tiếp sức)
admin.get(`/${a.campaigns}`, dashboardController.adminCampaigns);
admin.post(`/${a.campaigns}/${a.campActStatus}/:id`, dashboardController.adminUpdateActivityStatus);
admin.post(`/${a.campaigns}/${a.campActDelete}/:id`, dashboardController.adminDeleteActivity);
admin.post(`/${a.campaigns}/${a.campSupStatus}/:id`, dashboardController.adminUpdateSupportStatus);
admin.post(`/${a.campaigns}/${a.campSupDelete}/:id`, dashboardController.adminDeleteSupport);
admin.post(`/${a.campaigns}/${a.campSupDisburse}/:id`, dashboardController.adminDisburseSupport);

// Legacy admin links redirect cleanly into the 3 consolidated modules
admin.get(`/${a.organizations}`, (req, res) => res.redirect(`${paths.admin.users}?role=organizer`));
admin.get(`/${a.reports}`, (req, res) => res.redirect(paths.admin.campaigns));
admin.get(`/${a.analytics}`, (req, res) => res.redirect(paths.admin.home));
admin.get(`/${a.activity}`, (req, res) => res.redirect(paths.admin.home));
admin.get(`/${a.notifications}`, (req, res) => res.redirect(paths.admin.home));

// Organizer dashboard
organizer.get("/", organizerController.dashboard);

// 1. Tổ chức & Điều phối hoạt động
organizer.get(`/${o.activities}`, organizerController.activitiesPage);
organizer.get(`/${o.activities}/${o.activitiesNew}`, (req, res) => res.redirect(`${paths.organizer.activities}?new=1`));
organizer.get(`/${o.activities}/:id/${o.actEdit}`, (req, res) => res.redirect(`${paths.organizer.activities}?edit=${encodeURIComponent(req.params.id)}`));
organizer.post(`/${o.activities}`, organizerController.createActivity);
organizer.post(`/${o.activities}/:id/${o.actEdit}`, organizerController.updateActivity);
organizer.post(`/${o.activities}/:id/${o.actStatus}`, organizerController.updateActivityStatus);
organizer.post(`/${o.activities}/:id/${o.actDelete}`, organizerController.deleteActivity);
organizer.post(`/${o.activities}/:id/${o.actNotify}`, organizerController.notifyActivityVolunteers);

// 2. Xét duyệt & Phân công
organizer.get(`/${o.assignments}`, organizerController.assignmentsPage);
organizer.post(`/${o.assignments}/${o.assignmentsAdd}`, organizerController.addAssignment);
organizer.post(`/${o.assignments}/:id/${o.assignDecision}`, organizerController.decideRegistration);
organizer.post(`/${o.assignments}/:id/${o.assignTask}`, organizerController.assignTask);

// 3. Điểm danh & Nghiệm thu hoạt động
organizer.get(`/${o.attendance}`, organizerController.attendancePage);
organizer.get(`/${o.attendance}/:activityId/${o.attQr}`, organizerController.attendanceQr);
organizer.post(`/${o.attendance}/:activityId/${o.attRegenQr}`, organizerController.regenerateAttendanceQr);
organizer.post(`/${o.attendance}/:activityId/${o.attSendCode}`, organizerController.sendAttendanceCode);
organizer.post(`/${o.attendance}/:registrationId/${o.attComplete}`, organizerController.completeAndCertify);
organizer.get(`/${o.attendance}/:registrationId/${o.attCert}`, organizerController.viewCertificate);
organizer.get(`/${o.attendance}/:registrationId/${o.attCertQr}`, organizerController.certificateQr);

// 4. Quản lý chiến dịch Tiếp sức
organizer.get(`/${o.support}`, organizerController.supportPage);
organizer.get(`/${o.support}/${o.supportNew}`, (req, res) => res.redirect(`${paths.organizer.support}?new=1`));
organizer.post(`/${o.support}`, organizerController.createSupportCampaign);
organizer.post(`/${o.support}/:id/${o.supEdit}`, organizerController.updateSupportCampaign);
organizer.post(`/${o.support}/:id/${o.supStatus}`, organizerController.updateSupportStatus);
organizer.post(`/${o.support}/:id/${o.supDelete}`, organizerController.deleteSupportCampaign);
organizer.post(`/${o.support}/:id/${o.supContrib}`, organizerController.addContribution);
organizer.post(`/${o.support}/${o.supConfirm}/:contributionId`, organizerController.confirmContribution);
organizer.post(`/${o.support}/${o.supReject}/:contributionId`, organizerController.rejectContribution);
organizer.get(`/${o.support}/${o.supProof}/:contributionId`, organizerController.viewContributionProof);
organizer.post(`/${o.support}/${o.supBulk}`, organizerController.bulkDecideContributions);
organizer.post(`/${o.support}/${o.supReconcile}`, organizerController.reconcileStatementCsv);
organizer.get(`/${o.support}/${o.supReconcileSample}.csv`, organizerController.downloadReconcileSampleCsv);
organizer.post(`/${o.support}/${o.supSepay}`, organizerController.saveSepayConfig);
organizer.post(`/${o.support}/:id/${o.supDisburse}`, organizerController.addDisbursement);
organizer.get(`/${o.support}/:id/${o.supQr}`, organizerController.supportQr);

// 5. Tạo & gửi thông báo
organizer.get(`/${o.notifications}`, organizerController.notificationsPage);
organizer.post(`/${o.notifications}`, organizerController.createNotification);
organizer.post(`/${o.notifications}/:id/${o.notifDelete}`, organizerController.deleteNotification);

// 6. Thống kê & Báo cáo
organizer.get(`/${o.reports}`, organizerController.reportsPage);
organizer.get(`/${o.reports}/${o.reportExport}/:type.csv`, organizerController.exportReportCsv);
organizer.get(`/${o.reports}/${o.reportPrint}`, organizerController.printReportPage);

// 7. Cài đặt tổ chức, Bảo mật & Xác minh KYC
organizer.get(`/${o.settings}`, dashboardController.organizerSettings);
organizer.post(`/${o.settings}`, dashboardController.updateOrganizerSettings);
organizer.get(`/${o.settings}/${o.settingsPassword}`, (req, res) => res.redirect(`${paths.organizer.settings}#doi-mat-khau`));
organizer.post(`/${o.settings}/${o.settingsPassword}`, dashboardController.updateOrganizerPassword);
organizer.get(`/${o.verification}`, organizerController.verificationPage);
organizer.post(`/${o.verification}`, organizerController.submitVerification);
organizer.get(`/${o.verification}/${o.verificationFile}/:slot`, organizerController.viewVerificationFile);

// Backward-compatible redirects for previous organizer paths
organizer.get(["/campaigns", "/campaigns/new", "/campaigns/:id/edit"], (req, res) => res.redirect(paths.organizer.activities));
organizer.get(["/registrations", "/volunteers"], (req, res) => res.redirect(paths.organizer.assignments));
organizer.get(["/donations/money", "/donations/items", "/resources", "/finance"], (req, res) => res.redirect(paths.organizer.support));

module.exports = { admin, organizer };
