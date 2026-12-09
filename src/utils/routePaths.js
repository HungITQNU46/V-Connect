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
  logout: seg("auth:logout")
};

const volSeg = {
  attendanceQr: seg("vol:attendanceQr"),
  donationQr: seg("vol:donationQr")
};

const adminSeg = {
  users: seg("admin:users"),
  organizations: seg("admin:organizations"),
  campaigns: seg("admin:campaigns"),
  reports: seg("admin:reports"),
  activity: seg("admin:activity"),
  notifications: seg("admin:notifications"),
  analytics: seg("admin:analytics")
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
  supDisburse: seg("org:supDisburse"),
  supQr: seg("org:supQr"),

  notifications: seg("org:notifications"),
  notifDelete: seg("org:notifDelete"),

  reports: seg("org:reports"),
  reportExport: seg("org:reportExport"),
  reportPrint: seg("org:reportPrint"),

  settings: seg("org:settings"),
  settingsPassword: seg("org:settingsPassword")
};

const pubSeg = {
  registerActivity: seg("pub:registerActivity"),
  contributeSupport: seg("pub:contributeSupport"),
  supportQr: seg("pub:supportQr")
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
    logout: `${mount.auth}/${authSeg.logout}`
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
    organizations: `${mount.admin}/${adminSeg.organizations}`,
    campaigns: `${mount.admin}/${adminSeg.campaigns}`,
    reports: `${mount.admin}/${adminSeg.reports}`,
    activity: `${mount.admin}/${adminSeg.activity}`,
    notifications: `${mount.admin}/${adminSeg.notifications}`,
    analytics: `${mount.admin}/${adminSeg.analytics}`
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
    supportDisbursements: (id) => `${mount.organizer}/${orgSeg.support}/${encodeURIComponent(id)}/${orgSeg.supDisburse}`,
    supportQr: (id) => `${mount.organizer}/${orgSeg.support}/${encodeURIComponent(id)}/${orgSeg.supQr}`,

    notifications: `${mount.organizer}/${orgSeg.notifications}`,
    notificationDelete: (id) => `${mount.organizer}/${orgSeg.notifications}/${encodeURIComponent(id)}/${orgSeg.notifDelete}`,

    reports: `${mount.organizer}/${orgSeg.reports}`,
    reportExport: (type) => `${mount.organizer}/${orgSeg.reports}/${orgSeg.reportExport}/${encodeURIComponent(type)}.csv`,
    reportPrint: `${mount.organizer}/${orgSeg.reports}/${orgSeg.reportPrint}`,

    settings: `${mount.organizer}/${orgSeg.settings}`,
    settingsPassword: `${mount.organizer}/${orgSeg.settings}/${orgSeg.settingsPassword}`
  },
  publicApi: {
    registerActivityBase: `${mount.publicApi}/${pubSeg.registerActivity}`,
    contributeSupportBase: `${mount.publicApi}/${pubSeg.contributeSupport}`,
    supportQrBase: `${mount.publicApi}/${pubSeg.supportQr}`,
    registerActivity: (id) => `${mount.publicApi}/${pubSeg.registerActivity}/${encodeURIComponent(id)}`,
    contributeSupport: (id) => `${mount.publicApi}/${pubSeg.contributeSupport}/${encodeURIComponent(id)}`,
    supportQr: (id) => `${mount.publicApi}/${pubSeg.supportQr}/${encodeURIComponent(id)}`
  }
};

module.exports = paths;
