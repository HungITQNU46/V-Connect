const crypto = require("crypto");

function getCodecSecret() {
  return process.env.SESSION_SECRET || "vconnect-route-codec-fallback-secret-32chars";
}

function token(key, length = 10) {
  return crypto.createHmac("sha256", getCodecSecret()).update(`route:${key}`).digest("hex").slice(0, length);
}

function seg(key) {
  return token(key, 8);
}

const mount = {
  auth: `/v/${token("mount:auth")}`,
  volunteer: `/v/${token("mount:volunteer")}`,
  admin: `/v/${token("mount:admin")}`,
  organizer: `/v/${token("mount:organizer")}`,
  publicApi: `/v/${token("mount:publicApi")}`
};

const authSeg = {
  login: seg("auth:login"),
  register: seg("auth:register"),
  logout: seg("auth:logout"),
  forgotPassword: seg("auth:forgotPassword"),
  verifyOtp: seg("auth:verifyOtp"),
  resetPassword: seg("auth:resetPassword")
};

const volSeg = {
  attendanceQr: seg("vol:attendanceQr"),
  donationQr: seg("vol:donationQr")
};

const adminSeg = {
  users: seg("admin:users"),
  userToggle: seg("admin:userToggle"),
  userRole: seg("admin:userRole"),
  userDelete: seg("admin:userDelete"),

  organizations: seg("admin:organizations"),
  orgVerify: seg("admin:orgVerify"),
  kyc: seg("admin:kyc"),
  kycApprove: seg("admin:kycApprove"),
  kycReject: seg("admin:kycReject"),
  kycFile: seg("admin:kycFile"),

  campaigns: seg("admin:campaigns"),
  campActStatus: seg("admin:campActStatus"),
  campActDelete: seg("admin:campActDelete"),
  campSupStatus: seg("admin:campSupStatus"),
  campSupDelete: seg("admin:campSupDelete"),
  campSupDisburse: seg("admin:campSupDisburse"),
  campPostHide: seg("admin:campPostHide"),
  campPostDelete: seg("admin:campPostDelete"),
  campCommentHide: seg("admin:campCommentHide"),
  campCommentDelete: seg("admin:campCommentDelete"),

  reports: seg("admin:reports"),
  reportResolve: seg("admin:reportResolve"),

  activity: seg("admin:activity"),

  notifications: seg("admin:notifications"),
  notifDelete: seg("admin:notifDelete"),

  analytics: seg("admin:analytics"),
  analyticsExport: seg("admin:analyticsExport")
};

const orgSeg = {
  activities: seg("org:activities"),
  activitiesNew: seg("org:activitiesNew"),
  actEdit: seg("org:actEdit"),
  actStatus: seg("org:actStatus"),
  actDelete: seg("org:actDelete"),
  actNotify: seg("org:actNotify"),

  assignments: seg("org:assignments"),
  assignmentsAdd: seg("org:assignmentsAdd"),
  assignDecision: seg("org:assignDecision"),
  assignTask: seg("org:assignTask"),

  attendance: seg("org:attendance"),
  attQr: seg("org:attQr"),
  attRegenQr: seg("org:attRegenQr"),
  attSendCode: seg("org:attSendCode"),
  attCheckin: seg("org:attCheckin"),
  attComplete: seg("org:attComplete"),
  attCert: seg("org:attCert"),
  attCertQr: seg("org:attCertQr"),

  support: seg("org:support"),
  supportNew: seg("org:supportNew"),
  supEdit: seg("org:supEdit"),
  supStatus: seg("org:supStatus"),
  supDelete: seg("org:supDelete"),
  supContrib: seg("org:supContrib"),
  supConfirm: seg("org:supConfirm"),
  supReject: seg("org:supReject"),
  supProof: seg("org:supProof"),
  supBulk: seg("org:supBulk"),
  supReconcile: seg("org:supReconcile"),
  supReconcileSample: seg("org:supReconcileSample"),
  supSepay: seg("org:supSepay"),
  supDisburse: seg("org:supDisburse"),
  supQr: seg("org:supQr"),

  notifications: seg("org:notifications"),
  notifDelete: seg("org:notifDelete"),

  reports: seg("org:reports"),
  reportExport: seg("org:reportExport"),
  reportPrint: seg("org:reportPrint"),

  settings: seg("org:settings"),
  settingsPassword: seg("org:settingsPassword"),
  verification: seg("org:verification"),
  verificationFile: seg("org:verificationFile")
};

const pubSeg = {
  registerActivity: seg("pub:registerActivity"),
  contributeSupport: seg("pub:contributeSupport"),
  supportQr: seg("pub:supportQr"),
  qrAttendance: seg("pub:qrAttendance")
};

const paths = {
  home: "/",
  mount,
  seg: {
    auth: authSeg,
    volunteer: volSeg,
    admin: adminSeg,
    organizer: orgSeg,
    publicApi: pubSeg
  },
  auth: {
    login: `${mount.auth}/${authSeg.login}`,
    register: `${mount.auth}/${authSeg.register}`,
    logout: `${mount.auth}/${authSeg.logout}`,
    forgotPassword: `${mount.auth}/${authSeg.forgotPassword}`,
    verifyOtp: `${mount.auth}/${authSeg.verifyOtp}`,
    resetPassword: `${mount.auth}/${authSeg.resetPassword}`
  },
  volunteer: {
    home: mount.volunteer,
    attendanceQrBase: `${mount.volunteer}/${volSeg.attendanceQr}`,
    donationQrBase: `${mount.volunteer}/${volSeg.donationQr}`,
    attendanceQr: (id) => `${mount.volunteer}/${volSeg.attendanceQr}/${encodeURIComponent(id)}`,
    donationQr: (id) => `${mount.volunteer}/${volSeg.donationQr}/${encodeURIComponent(id)}`
  },
  admin: {
    home: mount.admin,
    users: `${mount.admin}/${adminSeg.users}`,
    userToggle: (id) => `${mount.admin}/${adminSeg.users}/${encodeURIComponent(id)}/${adminSeg.userToggle}`,
    userRole: (id) => `${mount.admin}/${adminSeg.users}/${encodeURIComponent(id)}/${adminSeg.userRole}`,
    userDelete: (id) => `${mount.admin}/${adminSeg.users}/${encodeURIComponent(id)}/${adminSeg.userDelete}`,

    organizations: `${mount.admin}/${adminSeg.organizations}`,
    orgVerify: (id) => `${mount.admin}/${adminSeg.organizations}/${encodeURIComponent(id)}/${adminSeg.orgVerify}`,
    kyc: `${mount.admin}/${adminSeg.kyc}`,
    kycApprove: (id) => `${mount.admin}/${adminSeg.kyc}/${encodeURIComponent(id)}/${adminSeg.kycApprove}`,
    kycReject: (id) => `${mount.admin}/${adminSeg.kyc}/${encodeURIComponent(id)}/${adminSeg.kycReject}`,
    kycFile: (id, slot) => `${mount.admin}/${adminSeg.kyc}/${encodeURIComponent(id)}/${adminSeg.kycFile}/${encodeURIComponent(slot)}`,

    campaigns: `${mount.admin}/${adminSeg.campaigns}`,
    campaignActivityStatus: (id) => `${mount.admin}/${adminSeg.campaigns}/${adminSeg.campActStatus}/${encodeURIComponent(id)}`,
    campaignActivityDelete: (id) => `${mount.admin}/${adminSeg.campaigns}/${adminSeg.campActDelete}/${encodeURIComponent(id)}`,
    campaignSupportStatus: (id) => `${mount.admin}/${adminSeg.campaigns}/${adminSeg.campSupStatus}/${encodeURIComponent(id)}`,
    campaignSupportDelete: (id) => `${mount.admin}/${adminSeg.campaigns}/${adminSeg.campSupDelete}/${encodeURIComponent(id)}`,
    campaignSupportDisburse: (id) => `${mount.admin}/${adminSeg.campaigns}/${adminSeg.campSupDisburse}/${encodeURIComponent(id)}`,
    campaignPostHide: (id) => `${mount.admin}/${adminSeg.campaigns}/${adminSeg.campPostHide}/${encodeURIComponent(id)}`,
    campaignPostDelete: (id) => `${mount.admin}/${adminSeg.campaigns}/${adminSeg.campPostDelete}/${encodeURIComponent(id)}`,
    campaignCommentHide: (id) => `${mount.admin}/${adminSeg.campaigns}/${adminSeg.campCommentHide}/${encodeURIComponent(id)}`,
    campaignCommentDelete: (id) => `${mount.admin}/${adminSeg.campaigns}/${adminSeg.campCommentDelete}/${encodeURIComponent(id)}`,

    reports: `${mount.admin}/${adminSeg.reports}`,
    reportResolve: (id) => `${mount.admin}/${adminSeg.reports}/${encodeURIComponent(id)}/${adminSeg.reportResolve}`,

    activity: `${mount.admin}/${adminSeg.activity}`,

    notifications: `${mount.admin}/${adminSeg.notifications}`,
    notificationDelete: (id) => `${mount.admin}/${adminSeg.notifications}/${encodeURIComponent(id)}/${adminSeg.notifDelete}`,

    analytics: `${mount.admin}/${adminSeg.analytics}`,
    analyticsExport: `${mount.admin}/${adminSeg.analytics}/${adminSeg.analyticsExport}.csv`
  },
  organizer: {
    home: mount.organizer,

    activities: `${mount.organizer}/${orgSeg.activities}`,
    activitiesNew: `${mount.organizer}/${orgSeg.activities}/${orgSeg.activitiesNew}`,
    activityEdit: (id) => `${mount.organizer}/${orgSeg.activities}/${encodeURIComponent(id)}/${orgSeg.actEdit}`,
    activityStatus: (id) => `${mount.organizer}/${orgSeg.activities}/${encodeURIComponent(id)}/${orgSeg.actStatus}`,
    activityDelete: (id) => `${mount.organizer}/${orgSeg.activities}/${encodeURIComponent(id)}/${orgSeg.actDelete}`,
    activityNotify: (id) => `${mount.organizer}/${orgSeg.activities}/${encodeURIComponent(id)}/${orgSeg.actNotify}`,

    assignments: `${mount.organizer}/${orgSeg.assignments}`,
    assignmentsAdd: `${mount.organizer}/${orgSeg.assignments}/${orgSeg.assignmentsAdd}`,
    assignmentDecision: (id) => `${mount.organizer}/${orgSeg.assignments}/${encodeURIComponent(id)}/${orgSeg.assignDecision}`,
    assignmentAssign: (id) => `${mount.organizer}/${orgSeg.assignments}/${encodeURIComponent(id)}/${orgSeg.assignTask}`,

    attendance: `${mount.organizer}/${orgSeg.attendance}`,
    attendanceQr: (id) => `${mount.organizer}/${orgSeg.attendance}/${encodeURIComponent(id)}/${orgSeg.attQr}`,
    attendanceRegenQr: (id) => `${mount.organizer}/${orgSeg.attendance}/${encodeURIComponent(id)}/${orgSeg.attRegenQr}`,
    attendanceSendCode: (id) => `${mount.organizer}/${orgSeg.attendance}/${encodeURIComponent(id)}/${orgSeg.attSendCode}`,
    attendanceCheckin: (id) => `${mount.organizer}/${orgSeg.attendance}/${encodeURIComponent(id)}/${orgSeg.attCheckin}`,
    attendanceComplete: (id) => `${mount.organizer}/${orgSeg.attendance}/${encodeURIComponent(id)}/${orgSeg.attComplete}`,
    attendanceCertificate: (id) => `${mount.organizer}/${orgSeg.attendance}/${encodeURIComponent(id)}/${orgSeg.attCert}`,
    attendanceCertificateQr: (id) => `${mount.organizer}/${orgSeg.attendance}/${encodeURIComponent(id)}/${orgSeg.attCertQr}`,

    support: `${mount.organizer}/${orgSeg.support}`,
    supportNew: `${mount.organizer}/${orgSeg.support}/${orgSeg.supportNew}`,
    supportEdit: (id) => `${mount.organizer}/${orgSeg.support}/${encodeURIComponent(id)}/${orgSeg.supEdit}`,
    supportStatus: (id) => `${mount.organizer}/${orgSeg.support}/${encodeURIComponent(id)}/${orgSeg.supStatus}`,
    supportDelete: (id) => `${mount.organizer}/${orgSeg.support}/${encodeURIComponent(id)}/${orgSeg.supDelete}`,
    supportContributions: (id) => `${mount.organizer}/${orgSeg.support}/${encodeURIComponent(id)}/${orgSeg.supContrib}`,
    supportContributionConfirm: (id) => `${mount.organizer}/${orgSeg.support}/${orgSeg.supConfirm}/${encodeURIComponent(id)}`,
    supportContributionReject: (id) => `${mount.organizer}/${orgSeg.support}/${orgSeg.supReject}/${encodeURIComponent(id)}`,
    supportContributionProof: (id) => `${mount.organizer}/${orgSeg.support}/${orgSeg.supProof}/${encodeURIComponent(id)}`,
    supportContributionsBulk: `${mount.organizer}/${orgSeg.support}/${orgSeg.supBulk}`,
    supportReconcileCsv: `${mount.organizer}/${orgSeg.support}/${orgSeg.supReconcile}`,
    supportReconcileSample: `${mount.organizer}/${orgSeg.support}/${orgSeg.supReconcileSample}.csv`,
    supportSepayConfig: `${mount.organizer}/${orgSeg.support}/${orgSeg.supSepay}`,
    supportDisbursements: (id) => `${mount.organizer}/${orgSeg.support}/${encodeURIComponent(id)}/${orgSeg.supDisburse}`,
    supportQr: (id) => `${mount.organizer}/${orgSeg.support}/${encodeURIComponent(id)}/${orgSeg.supQr}`,

    notifications: `${mount.organizer}/${orgSeg.notifications}`,
    notificationDelete: (id) => `${mount.organizer}/${orgSeg.notifications}/${encodeURIComponent(id)}/${orgSeg.notifDelete}`,

    reports: `${mount.organizer}/${orgSeg.reports}`,
    reportExport: (type) => `${mount.organizer}/${orgSeg.reports}/${orgSeg.reportExport}/${encodeURIComponent(type)}.csv`,
    reportPrint: `${mount.organizer}/${orgSeg.reports}/${orgSeg.reportPrint}`,

    settings: `${mount.organizer}/${orgSeg.settings}`,
    settingsPassword: `${mount.organizer}/${orgSeg.settings}/${orgSeg.settingsPassword}`,
    verification: `${mount.organizer}/${orgSeg.verification}`,
    verificationFile: (slot) => `${mount.organizer}/${orgSeg.verification}/${orgSeg.verificationFile}/${encodeURIComponent(slot)}`
  },
  publicApi: {
    registerActivityBase: `${mount.publicApi}/${pubSeg.registerActivity}`,
    contributeSupportBase: `${mount.publicApi}/${pubSeg.contributeSupport}`,
    supportQrBase: `${mount.publicApi}/${pubSeg.supportQr}`,
    qrAttendance: `${mount.publicApi}/${pubSeg.qrAttendance}`,
    registerActivity: (id) => `${mount.publicApi}/${pubSeg.registerActivity}/${encodeURIComponent(id)}`,
    contributeSupport: (id) => `${mount.publicApi}/${pubSeg.contributeSupport}/${encodeURIComponent(id)}`,
    supportQr: (id) => `${mount.publicApi}/${pubSeg.supportQr}/${encodeURIComponent(id)}`
  }
};

module.exports = paths;
