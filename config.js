/**
 * =====================================================================
 *  KratobYod — ตั้งค่าเจ้าของร้าน (พร้อมขึ้นเว็บจริง)
 * =====================================================================
 *  - รูป QR PromptPay ของจริงจาก K+ ถูกฝังไว้ที่ promptpay_qr.jpg แล้ว
 *  - เหลือแก้แค่ LINE_OA_URL (ลิงก์ LINE / Facebook แชทสำหรับให้ลูกค้าส่งสลิป)
 *  - ลากโฟลเดอร์ `shopee_tiktok_recon` ทั้งโฟลเดอร์ไปวางบน https://app.netlify.com/drop
 *    หรือ Cloudflare Pages -> ได้ลิงก์เว็บรับเงินจริงทันที!
 */
window.KRATOBYOD_CONFIG = {
  // รูป QR พร้อมเพย์ของจริงที่ออกโดยธนาคาร (ถ้ามีค่านี้จะใช้รูปนี้แทนการเจน QR เอง)
  QR_IMAGE_URL: "promptpay_qr.jpg",

  // สำรอง (ไม่ต้องใส่เบอร์ส่วนตัวหากใช้ QR_IMAGE_URL ด้านบนแล้ว)
  PROMPTPAY_ID: "",

  // ชื่อบัญชีแสดงใต้ QR Code
  ACCOUNT_DISPLAY_NAME: "นาย ชัยอนันต์ กอบกระโทก (K+ xxx-x-x9153-x)",

  // ลิงก์แชทสำหรับให้ลูกค้าส่งสลิปเพื่อรับรหัสปลดล็อก (ถอดรหัสจาก QR LINE ของคุณแล้ว 100%)
  LINE_OA_URL: "https://line.me/ti/p/VE9RFEcAwk",

  // รูป QR LINE สำหรับลูกค้าบนคอมพ์สแกนแอดส่งสลิป
  LINE_QR_IMAGE_URL: "line_qr.jpg",

  // ราคาปลดล็อก Export เต็มต่อรอบ (บาท)
  PRICE_THB: 99,

  // ราคาแพ็กเกจเหมาเดือน (บาท)
  MONTHLY_PRICE_THB: 299,

  // Salt ลับสำหรับตรวจรหัสปลดล็อกที่ออกโดย AI HoldCo Boardroom (ต้องตรงกับ holdco/unlock.py)
  UNLOCK_SALT: "KRATOBYOD-HOLDCO-2026",

  // ลิงก์ Cloudflare Worker ตรวจสลิปอัตโนมัติ 24 ชม. (เชื่อมต่อกับบัญชี Cloudflare ของคุณแล้ว!)
  SLIP_VERIFY_API: "https://kratobyod-slip-verifier.big-map6004.workers.dev",

  // ท่อ Telemetry (ทำงานอัตโนมัติเมื่อรันผ่าน HoldCo Local Server)
  TELEMETRY_ENDPOINT: "",
};
