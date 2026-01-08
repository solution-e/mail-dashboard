import { google } from 'googleapis';
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/route";

export async function POST(req: Request) {
  const session: any = await getServerSession(authOptions);
  if (!session) return Response.json({ error: "인증 세션이 만료되었습니다." }, { status: 401 });

  const { subject, htmlContent, attachmentIds, recipients } = await req.json();
  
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

        // ---------------------------------------------------------
        // [ReactQuill HTML 처리]
        // ---------------------------------------------------------
        let formattedBody = htmlContent || "";

        // 1. 템플릿 변수 치환
        formattedBody = formattedBody
          .replace(/{{성함}}/g, name || "")
          .replace(/{{회사명}}/g, company || "");

        // 2. ReactQuill의 빈 <p> 태그 처리 (개행 표현용)
        formattedBody = formattedBody
          .replace(/<p><br><\/p>/g, '<p>&nbsp;</p>')  // 빈 줄 유지
          .replace(/<p>\s*<\/p>/g, '<p>&nbsp;</p>');   // 공백만 있는 p도 유지

        // 3. HTML 조립
        const styledHtml = `
          <!DOCTYPE html>
          <html>
            <head>
              <meta charset="UTF-8">
              <style>
                body { 
                  margin: 0; 
                  padding: 0; 
                  font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; 
                  font-size: 14px; 
                  line-height: 1.6;
                  color: #000000;
                }
                .mail-content p {
                  margin: 0 0 10px 0;  /* p 태그 간격 */
                }
                .mail-content p:last-child {
                  margin-bottom: 0;
                }
              </style>
            </head>
            <body>
              <div class="mail-content">
                ${formattedBody}
              </div>
            </body>
          </html>
        `;

        const finalSubject = subject.replace(/{{성함}}/g, name || "");
        const boundary = "unique_boundary_separator_403";
        
        // 발신자 정보 설정
        const senderName = session.user?.name || "보내는 사람"; 
        const senderEmail = session.user?.email || "";
        const encodedSenderName = Buffer.from(senderName).toString('base64');

        let parts = [
          `From: =?utf-8?B?${encodedSenderName}?= <${senderEmail}>`,
          `To: ${email}`,
          `Subject: =?utf-8?B?${Buffer.from(finalSubject).toString('base64')}?=`,
          `Content-Type: multipart/mixed; boundary=${boundary}`,
          ``,
          `--${boundary}`,
          `Content-Type: text/html; charset=utf-8`,
          `Content-Transfer-Encoding: base64`,
          ``,
          Buffer.from(styledHtml).toString('base64'),
          ``
        ];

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