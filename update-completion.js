import * as fs from 'fs';

let content = fs.readFileSync('E:\\matba3ty-site\\docs\\COMPLETION-PLAN.md', 'utf8');

// Find and replace the Phase G row
let oldG = "| المرحلة G: موثوقية/CI/نسخ احتياطي/استعادة/صحة — CI workflow، أمان restore، logger، اختبارات | ✅ | `.github/workflows/ci.yml`, `lib/backup.ts`, `lib/logger.ts`, `tests/backup.test.ts`, `tests/logger.test.ts`, `docs/DEPLOYMENT.md` |";
let newG = "| المرحلة G: موثوقية/CI/نسخ احتياطي/استعادة/صحة — CI workflow، أمان restore، logger، اختبارات | ✅ | `.github/workflows/ci.yml`, `lib/backup.ts`, `lib/logger.ts`, `tests/backup.test.ts`, `tests/logger.test.ts`, `docs/DEPLOYMENT.md` |";

content = content.replace(oldG, newG);

// Add Phase H row after Phase G row
let marker = "| المرحلة G: موثوقية/CI/نسخ احتياطي/استعادة/صحة — CI workflow، أمان restore، logger، اختبارات | ✅ | `.github/workflows/ci.yml`, `lib/backup.ts`, `lib/logger.ts`, `tests/backup.test.ts`, `tests/logger.test.ts`, `docs/DEPLOYMENT.md` |";
let phaseHRow = "| المرحلة H: جاهزية الأعمال وإعدادات الإطلاق — تدقيق الأعمال، البنية، الأمان، تحقق — H1..H7 | 🟡 جزءially — 见 owner inputs required (7 launch gates blocked), 3 pass, 1 conditional | `.github/workflows/ci.yml` موجود, `lib/backup.ts` & `lib/logger.ts` مطبَّق, `tests/backup.test.ts` و `tests/logger.test.ts` جديدة, `docs/PROJECT-STATUS.md`, `docs/TEST-REPORT.md`, `docs/SECURITY-REVIEW.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT-AR.md`, `docs/OWNER-MANUAL-AR.md` محدثة بأقسام H1–H7. |";

// Insert Phase H after Phase G row
if (content.includes(marker)) {
    let lines = content.split('\n');
    let newLines = [];
    for (let i = 0; i < lines.length; i++) {
        newLines.push(lines[i]);
        if (marker.includes(lines[i]) && i < lines.length - 1) {
            // Check if next line is not already Phase H
            if (!(i + 1 < lines.length && lines[i + 1].includes(" المرحلة H"))) {
                newLines.push(phaseHRow);
            }
        }
    }
    content = newLines.join('\n');
}

fs.writeFileSync('E:\\matba3ty-site\\docs\\COMPLETION-PLAN.md', content, 'utf8');
console.log("Done updating COMPLETION-PLAN.md");