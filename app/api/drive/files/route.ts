// app/api/drive/files/route.ts
import { google } from 'googleapis';
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../auth/[...nextauth]/route";

export async function GET(req: Request) {
  const session: any = await getServerSession(authOptions);
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  // URL 쿼리에서 folderId를 가져오고, 없으면 지정하신 폴더 ID를 기본값으로 사용합니다.
  const { searchParams } = new URL(req.url);
  const folderId = searchParams.get('folderId') || '1OPtn6zRyIGNIK5shU-Yfor8dOq5vk_wj';

  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: session.accessToken });
  const drive = google.drive({ version: 'v3', auth });

  try {
    const response = await drive.files.list({
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      pageSize: 100,
      fields: 'files(id, name, mimeType, parents)',
      // ✅ 특정 폴더 안에 있는 항목들만 쿼리합니다.
      q: `'${folderId}' in parents and trashed = false`,
    });

    return Response.json({ files: response.data.files || [] });
  } catch (error: any) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}