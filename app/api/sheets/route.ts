import { google } from 'googleapis';
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/route"; // 수정한 경로

export async function GET() {
  const session: any = await getServerSession(authOptions);
  
  if (!session || !session.accessToken) {
    return Response.json({ error: "세션이 없거나 토큰이 만료되었습니다. 다시 로그인해주세요." }, { status: 401 });
  }

  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: session.accessToken });

  const sheets = google.sheets({ version: 'v4', auth });

  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: 'testacc!A:D', // 'Sheet1'이 실제 시트 이름인지 확인하세요!
    });

    return Response.json(response.data.values);
  } catch (error: any) {
    console.error("Google Sheets API Error:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}