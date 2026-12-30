// Guided tour: content and pure logic (no DOM), so it can be unit-tested with node --test.
// Every string here is trusted, static text. Nothing from the server or the user goes through it.

export const TOUR_KEY = "tour";
export const TOUR_SEEN = "seen";

const ART = (inner) => `<svg viewBox="0 0 160 96" width="160" height="96" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const OAK = 'stroke="var(--oak)"', GR = 'stroke="var(--gr)"', INK = 'stroke="var(--ink)"';
const BODY = `<rect x="44" y="12" width="72" height="72" rx="4" ${OAK} fill="var(--sf)"/>`;

export const TOUR_STEPS = [
  { id: "intro", target: null, title: "ברוכים הבאים לנגריה",
    text: "כאן מעצבים ארון בדיוק במידות שלכם, בתלת-ממד, ומקבלים מחיר מיד. הסיור לוקח כשלוש דקות, ואפשר לדלג עליו בכל רגע.",
    art: ART(`${BODY}<path d="M80 12v72M62 48h.01M98 48h.01" ${OAK}/><path d="M122 18l6 6 12-14" ${GR}/>`) },
  { id: "dims", target: '#stepper [data-step="1"]', title: "שלב 1: מידות",
    text: "מתחילים ברוחב, בגובה ובעומק. האתר מציג את הטווח המותר לכל מידה, ומתריע כשהבחירה לא ניתנת לייצור.",
    art: ART(`${BODY}<path d="M44 94h72M44 90v8M116 90v8M130 12v72M126 12h8M126 84h8" ${GR}/>`) },
  { id: "interior", target: '#stepper [data-step="2"]', title: "שלב 2: פנים",
    text: "בוחרים חלוקה פנימית: תאים, מדפים, מגירות ומוט תלייה. לחיצה על תא בתצוגה פותחת אותו לעריכה.",
    art: ART(`${BODY}<path d="M80 12v72M50 36h24M50 58h24M86 30h24M86 66h24" ${OAK}/><path d="M86 26h24" ${GR}/>`) },
  { id: "exterior", target: '#stepper [data-step="3"]', title: "שלב 3: חוץ",
    text: "בוחרים חומר, דלתות וידיות. הבחירה משפיעה גם על המחיר, וההשפעה מופיעה מיד.",
    art: ART(`${BODY}<path d="M80 12v72" ${OAK}/><path d="M72 42v12M88 42v12" ${GR} stroke-width="4"/>`) },
  { id: "view3d", target: ".stage", title: "תצוגת תלת-ממד",
    text: "גוררים כדי לסובב, וגלגלת העכבר לזום. הכפתור \"קווים ומידות\" מציג שרטוט, ואפשר לפתוח ולסגור את הדלתות. במקלדת: חצים לסיבוב, פלוס ומינוס לזום.",
    art: ART(`<path d="M50 34l30-14 30 14v36l-30 14-30-14z M50 34l30 14 30-14 M80 48v36" ${OAK} fill="var(--sf)"/><path d="M124 20c10 6 14 16 8 26M132 46l-1-9 8 3" ${GR}/>`) },
  { id: "noa", target: "#chat", title: "נועה, העוזרת הדיגיטלית",
    text: "אפשר לבקש מנועה שינוי בעיצוב במקום לעשות אותו ידנית, ולשאול אותה למה המחיר יצא כך. היא פועלת על אותו עיצוב שאתם רואים.",
    art: ART(`<rect x="22" y="14" width="78" height="30" rx="8" ${OAK} fill="var(--sf)"/><rect x="60" y="52" width="78" height="30" rx="8" ${GR} fill="var(--sf)"/><path d="M36 26h50M36 34h30M74 64h50M74 72h30" ${INK}/>`) },
  { id: "price", target: "#price", title: "מחיר מתעדכן",
    text: "המחיר מתעדכן אחרי כל שינוי. כשאי אפשר לחשב מחיר לבחירה מסוימת, מוצג שהוא לא זמין, ולא מחיר שגוי.",
    art: ART(`<path d="M30 48l30-30h56v24l-30 30H60z" ${OAK} fill="var(--sf)"/><circle cx="48" cy="40" r="3" ${OAK}/><path d="M92 36h-12a7 7 0 000 14h10a7 7 0 010 14H78M86 30v40" ${GR}/>`) },
  { id: "order", target: '#stepper [data-step="4"]', title: "הנגר בודק, ואז משלמים",
    text: "בשלב הסיכום שולחים את העיצוב לנגר. הוא מאשר, או שולח גרסה מתוקנת לאישורכם. קישור לתשלום נשלח רק אחרי האישור.",
    art: ART(`<rect x="44" y="14" width="72" height="72" rx="6" ${OAK} fill="var(--sf)"/><path d="M62 10h36v10H62zM60 40l8 8 14-16M60 66h40" ${GR}/>`) },
  { id: "done", target: null, title: "מוכנים להתחיל",
    text: "אפשר לחזור לסיור בכל רגע מהכפתור \"סיור מודרך\" בכותרת. בהצלחה בעיצוב.",
    art: ART(`${BODY}<path d="M80 12v72" ${OAK}/><path d="M66 48h-.01M94 48h.01" ${GR} stroke-width="5"/>`) },
];

/** True when the visitor has not finished or skipped the tour on this browser. Storage may throw or be missing. */
export function shouldAutoOpen(storage) {
  if (!storage) return false;
  try { return storage.getItem(TOUR_KEY) !== TOUR_SEEN; } catch { return false; }
}

export function markSeen(storage) {
  try { storage?.setItem(TOUR_KEY, TOUR_SEEN); } catch { /* private mode: the tour just opens again next time */ }
}

/** Next index for a step in direction dir (+1 or -1), or null when the tour ends (past the last step). Never goes below 0. */
export function move(index, dir, count) {
  const next = index + dir;
  if (next < 0) return 0;
  return next >= count ? null : next;
}

export const progressLabel = (index, count) => `צעד ${index + 1} מתוך ${count}`;
