//app\api\mail\settings\route.ts
import { google } from 'googleapis';
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../auth/[...nextauth]/route";

export async function GET() {
  try {
    const session: any = await getServerSession(authOptions);
    
    // 1. 세션 및 토큰 확인
    if (!session || !session.accessToken) {
      console.error("❌ 서버 에러: 세션 또는 액세스 토큰이 없습니다.");
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const auth = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET
    );
    auth.setCredentials({ access_token: session.accessToken });

    const gmail = google.gmail({ version: 'v1', auth });

    // 2. Gmail 서명 설정 가져오기
    console.log("🔍 Gmail 서명을 불러오는 중...");
    const response = await gmail.users.settings.sendAs.list({
      userId: 'me'
    });

    const primarySendAs = response.data.sendAs?.find(sendAs => sendAs.isPrimary);
    const signature = primarySendAs?.signature || "";

    console.log("✅ 서명 로드 성공!");
    return Response.json({ signature });

  } catch (error: any) {
    // 3. 상세 에러 로그 출력 (여기서 500 에러의 진짜 이유가 나옵니다)
    console.error("❌ /api/mail/settings 상세 에러:", error.response?.data || error.message);
    
    // 만약 에러 내용에 'accessNotConfigured'가 있다면 Gmail API를 활성화해야 합니다.
    return Response.json({ 
      error: "서명을 불러오는 중 서버 에러가 발생했습니다.",
      details: error.message 
    }, { status: 500 });
  }
}