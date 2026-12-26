export const CATEGORY_HE: Record<string, string> = {
  fuel: "דלק",
  parts: "חלפים ותיקונים",
  insurance: "ביטוח",
  other: "אחר",
};

export const PAGE_STATUS_HE: Record<string, string> = {
  pending: "ממתין לקריאה",
  processing: "נקרא עכשיו",
  accepted: "נקלט",
  unreadable: "צריך את אישורך",
  possible_duplicate: "כפילות אפשרית",
  duplicate: "כפילות, לא נספר",
};

export const PAGE_FLAG_HE: Record<string, string> = {
  declined: "לא הצלחנו לקרוא את העמוד.",
  not_readable: "העמוד לא קריא (מטושטש, חתוך או מקומט).",
  not_expense: "לא נראה כמו קבלה או חשבונית.",
  missing_total: "לא נמצא סכום.",
  missing_date: "לא נמצא תאריך, ולכן שויך לחודש שבחרת בצילום, או לחודש שבו הועלה.",
  date_in_future: "התאריך שנקרא הוא בעתיד, ולכן שויך לחודש שבחרת בצילום, או לחודש שבו הועלה.",
  date_too_old: "תאריך מלפני יותר משנה וחצי.",
  credit: "זיכוי (סכום שלילי).",
  vat_mismatch: 'המע"מ לא מתאים ל-18% מהסכום. כדאי לבדוק.',
  vat_missing: 'חשבונית מס בלי מע"מ מודפס.',
  fuel_no_vehicle: "קבלת דלק בלי מספר רכב.",
  other_customer: "המסמך רשום על מספר עוסק אחר משלך.",
  possible_duplicate: "נראה כמו הוצאה שכבר נקלטה (אותו ספק, תאריך וסכום).",
  same_page: "בדיוק אותו עמוד כבר הועלה. לא נקרא שוב ולא נספר.",
  edited: "תוקן ידנית.",
};

export const EXPENSE_UPLOAD_ERRORS: Record<string, string> = {
  unsupported: "סוג הקובץ לא נתמך. אפשר להעלות PDF, תמונה (JPG או PNG), צילום מסך או ZIP.",
  heic: "זו תמונה בפורמט HEIC. כשבוחרים תמונה מהגלריה דרך הכפתור כאן, האייפון ממיר אותה לבד. אם שלחת קובץ HEIC, אפשר לשמור אותו כ-JPG ולנסות שוב.",
  too_many_pages: "יש יותר מ-30 עמודים בקובץ אחד. אפשר לפצל אותו לכמה קבצים.",
  zip_too_big: "קובץ ה-ZIP גדול מדי (יותר מ-40 קבצים או 30MB אחרי פתיחה).",
  unreadable_pdf: "לא הצלחנו לפתוח את ה-PDF. ייתכן שהוא פגום או מוגן בסיסמה.",
  empty: "הקובץ ריק.",
  too_large: "הקובץ גדול מ-4MB. אפשר לפצל אותו, או להעלות את התמונות אחת אחת.",
  failed: "ההעלאה נכשלה. נסה/י שוב.",
};

export const DOC_TYPE_HE: Record<string, string> = {
  tax_invoice: "חשבונית מס",
  tax_invoice_receipt: "חשבונית מס / קבלה",
  receipt: "קבלה",
  credit_note: "חשבונית זיכוי",
  other: "מסמך אחר",
};

export const MONTH_HE = (month: string) =>
  new Date(`${month.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("he-IL", { month: "long", year: "numeric", timeZone: "Asia/Jerusalem" });
