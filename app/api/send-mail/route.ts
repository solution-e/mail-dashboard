import { google } from 'googleapis';
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/route";
import nodemailer from 'nodemailer';

export async function POST(req: Request) {
  const session: any = await getServerSession(authOptions);
  if (!session) return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });

  const { email, name, company, rowIndex } = await req.json();

  // 구글 드라이브/시트용 인증
  const auth = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  );
  auth.setCredentials({ access_token: session.accessToken });

  const drive = google.drive({ version: 'v3', auth });
  const sheets = google.sheets({ version: 'v4', auth });

  try {
    // --- 설정 ---
    const LOGO_ID = '18qliSx2jIajJ8GJUz9PV44nsfAPe8M8T'; 
    const ATTACHMENT_IDS = ['PDF_파일_ID_1', 'PDF_파일_ID_2']; 
    // -----------

    // 1. 파일 가져오기 (에러 방지 처리 추가)
    let logoData: Buffer | null = null;
    try {
        const logoResp = await drive.files.get({ fileId: LOGO_ID, alt: 'media' }, { responseType: 'arraybuffer' });
        logoData = Buffer.from(logoResp.data as ArrayBuffer);
    } catch (e) { console.log('로고 로드 실패'); }

    const attachments = await Promise.all(ATTACHMENT_IDS.map(async (id) => {
      try {
        const fileMeta = await drive.files.get({ fileId: id, fields: 'name' });
        const content = await drive.files.get({ fileId: id, alt: 'media' }, { responseType: 'arraybuffer' });
        return {
          filename: fileMeta.data.name || 'document.pdf',
          content: Buffer.from(content.data as ArrayBuffer)
        };
      } catch (e) { return null; }
    }));
    
    // 유효한 첨부파일만 필터링
    const validAttachments = attachments.filter(a => a !== null) as any[];

    if (logoData) {
        validAttachments.push({
            filename: 'logo.jpg',
            content: logoData,
            cid: 'logo'
        });
    }

    // 2. [핵심] Nodemailer 전송 설정 (인코딩 강제)
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        type: 'OAuth2',
        user: session.user.email,
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        accessToken: session.accessToken,
      },
    });

    // 제목과 본문 데이터 정리
    const safeName = name || "";
    const safeCompany = company || "";
    const mailSubject = `[${safeCompany}] ${safeName}님, 전시회 초청 및 새해 인사 드립니다.`;

    // 3. 메일 보내기
    await transporter.sendMail({
      from: {
        name: session.user.name || "보낸사람", // 이름 명시
        address: session.user.email
      },
      to: email,
      subject: mailSubject, // Nodemailer는 기본적으로 UTF-8을 지원하지만, 아래 옵션으로 보강
      html: `
        <!DOCTYPE html>
        <html lang="ko">
        <head><meta charset="UTF-8"></head>
        <body>
          <p>안녕하세요, ${safeName}님.</p>
          <p>${safeCompany}와 함께하게 되어 기쁩니다. 전시회 안내 자료를 첨부하오니 확인 부탁드립니다.</p>
          <br>
          <img src="cid:logo" width="150" alt="Logo">
          <p>새해 복 많이 받으세요!</p>
        </body>
        </html>
      `,
      attachments: validAttachments,
      encoding: 'utf-8' // [중요] 전체 인코딩 명시
    });

    // 4. 시트 업데이트
    if (rowIndex !== undefined) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: process.env.GOOGLE_SHEET_ID,
          range: `Sheet1!D${Number(rowIndex) + 1}`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: [['완료']] },
        });
    }

    return Response.json({ success: true });
  } catch (error: any) {
    console.error("Mail Error:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}