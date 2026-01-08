import { google } from 'googleapis';
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/route";

export async function POST(req: Request) {
  const session: any = await getServerSession(authOptions);
  if (!session) return Response.json({ error: "인증 세션이 만료되었습니다." }, { status: 401 });

  // ✅ [수정] ccAddress를 프론트엔드에서 받아옵니다.
  const { subject, htmlContent, attachmentIds, recipients, ccAddress } = await req.json();
  
  const auth = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  );
  auth.setCredentials({ access_token: session.accessToken });

  const drive = google.drive({ version: 'v3', auth });
  const sheets = google.sheets({ version: 'v4', auth });
  const gmail = google.gmail({ version: 'v1', auth });

  try {
    // 1. 첨부파일 가져오기
    const attachments = await Promise.all((attachmentIds || []).map(async (id: string) => {
      const file = await drive.files.get(
        { fileId: id, alt: 'media', supportsAllDrives: true }, 
        { responseType: 'arraybuffer' }
      );
      const meta = await drive.files.get(
        { fileId: id, fields: 'name, mimeType', supportsAllDrives: true }
      );
      return { 
        filename: meta.data.name, 
        mimeType: meta.data.mimeType,
        content: Buffer.from(file.data as ArrayBuffer).toString('base64') 
      };
    }));

    // 2. 메일 발송 루프
    for (const person of recipients) {
      try {
        const [name, email, company, status, realIdx] = person;
        if (!realIdx) continue;

        // HTML 본문 처리
        let formattedBody = htmlContent || "";
        formattedBody = formattedBody
          .replace(/{{성함}}/g, name || "")
          .replace(/{{회사명}}/g, company || "")
          .replace(/<p><br><\/p>/g, '<p>&nbsp;</p>')
          .replace(/<p>\s*<\/p>/g, '<p>&nbsp;</p>');

        const styledHtml = `
          <!DOCTYPE html>
          <html>
            <head>
              <meta charset="UTF-8">
              <style>
                body { margin: 0; padding: 0; font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; font-size: 14px; line-height: 1.6; color: #000000; }
                .mail-content p { margin: 0 0 10px 0; }
                .mail-content p:last-child { margin-bottom: 0; }
              </style>
            </head>
            <body>
              <div class="mail-content">${formattedBody}</div>
            </body>
          </html>
        `;

        const finalSubject = subject.replace(/{{성함}}/g, name || "");
        const boundary = "unique_boundary_separator_403";
        
        const senderName = session.user?.name || "보내는 사람"; 
        const senderEmail = session.user?.email || "";
        const encodedSenderName = `=?utf-8?B?${Buffer.from(senderName).toString('base64')}?=`;
        const encodedSubject = `=?utf-8?B?${Buffer.from(finalSubject).toString('base64')}?=`;

        // ✅ [핵심 수정] 헤더 조립 시 CC가 있으면 추가합니다.
        let headers = [
          `From: ${encodedSenderName} <${senderEmail}>`,
          `To: ${email}`
        ];

        // CC가 입력되어 있다면 헤더에 추가
        if (ccAddress && ccAddress.trim() !== "") {
          headers.push(`Cc: ${ccAddress}`);
        }

        headers.push(
          `Subject: ${encodedSubject}`,
          `Content-Type: multipart/mixed; boundary=${boundary}`,
          ``
        );

        // 본문 파트 시작
        let parts = [
          ...headers,
          `--${boundary}`,
          `Content-Type: text/html; charset=utf-8`,
          `Content-Transfer-Encoding: base64`,
          ``,
          Buffer.from(styledHtml).toString('base64'),
          ``
        ];

        // 첨부파일 추가
        attachments.forEach(file => {
          parts.push(
            `--${boundary}`,
            `Content-Type: ${file.mimeType || 'application/octet-stream'}; name="${file.filename}"`,
            `Content-Transfer-Encoding: base64`,
            `Content-Disposition: attachment; filename="${file.filename}"`,
            ``,
            file.content,
            ``
          );
        });
        
        parts.push(`--${boundary}--`);
        const rawMessage = parts.join("\r\n");

        await gmail.users.messages.send({
          userId: 'me',
          requestBody: {
            raw: Buffer.from(rawMessage).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
          }
        });

        await sheets.spreadsheets.values.update({
          spreadsheetId: process.env.GOOGLE_SHEET_ID,
          range: `Sheet1!D${realIdx}`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: [['완료']] }
        });

      } catch (err: any) {
        console.error(`개별 발송 실패 (${person[0]}):`, err.message);
      }
    }

    return Response.json({ success: true });
  } catch (error: any) {
    console.error("전체 에러:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}