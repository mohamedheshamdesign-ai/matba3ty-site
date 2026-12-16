// Fixed at build time; public access is independent of the private preview gate.
export const isPrelaunch = () => process.env.NEXT_PUBLIC_MATBA3TY_PRELAUNCH === "true";
export const prelaunchNotice = "مطبعتي في مرحلة الإطلاق الأولي. الأسعار تقديرية والطلبات تحتاج تأكيد صاحب المطبعة. إرسال الطلب لا يبدأ الطباعة أو الدفع أو الشحن.";
export const prelaunchNoticeEn = "Pre-launch: prices are estimates and requests need owner confirmation. Submission does not start production, payment or shipping.";
