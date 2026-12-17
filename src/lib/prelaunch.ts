// Fixed at build time; public access is independent of the private preview gate.
export const isPrelaunch = () => process.env.NEXT_PUBLIC_MATBA3TY_PRELAUNCH === "true";
export const prelaunchNotice = "مطبعتي في مرحلة الإطلاق الأولي. أسماء وصور القائمة الأصلية للتصفح؛ التوافر والمواصفات غير مؤكدة. استقبال الطلبات متوقف مؤقتاً.";
export const prelaunchNoticeEn = "Pre-launch: original catalog labels and images are for browsing; availability and specifications are unconfirmed. New requests are paused.";
