'use client';

import { signIn, signOut, useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import dynamic from 'next/dynamic';

const ReactQuill = dynamic(() => import('react-quill-new'), { 
  ssr: false, 
  loading: () => <div className="h-64 bg-gray-100 animate-pulse rounded-lg" />
});
import 'react-quill-new/dist/quill.snow.css';

const ROOT_FOLDER_ID = '1OPtn6zRyIGNIK5shU-Yfor8dOq5vk_wj'; // 본인 폴더 ID 유지

export default function MailFlowDashboard() {
  const { data: session } = useSession();
  
  const [customers, setCustomers] = useState<any[]>([]);
  const [driveFiles, setDriveFiles] = useState<any[]>([]);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [selectedCustomerIdxs, setSelectedCustomerIdxs] = useState<number[]>([]);
  
  const [currentFolderId, setCurrentFolderId] = useState<string>(ROOT_FOLDER_ID);
  const [folderHistory, setFolderHistory] = useState<string[]>([]);
  
  const [subject, setSubject] = useState("");
  const [ccAddress, setCcAddress] = useState(""); // ✅ [추가] 참조 주소 상태
  const [content, setContent] = useState("");
  const [isSending, setIsSending] = useState(false);

  // 파일 목록 가져오기
  const fetchFiles = (folderId: string) => {
    fetch(`/api/drive/files?folderId=${folderId}`)
      .then(res => res.json())
      .then(data => setDriveFiles(data.files || []))
      .catch(() => setDriveFiles([]));
  };

  useEffect(() => {
    if (session) {
      fetch('/api/sheets').then(res => res.json()).then(data => setCustomers(Array.isArray(data) ? data : []));
      fetchFiles(currentFolderId);
    }
  }, [session]);

  const handleFolderClick = (folderId: string) => {
    setFolderHistory(prev => [...prev, currentFolderId]);
    setCurrentFolderId(folderId);
    fetchFiles(folderId);
  };

  const goBack = () => {
    const prev = [...folderHistory];
    const last = prev.pop();
    if (last) {
      setFolderHistory(prev);
      setCurrentFolderId(last);
      fetchFiles(last);
    }
  };

  const toggleFileSelection = (id: string) => {
    setSelectedFileIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleBulkSend = async () => {
    const targets = customers.slice(1)
      .map((row, i) => [
        row[0] || "",        // name
        row[1] || "",        // email
        row[2] || "",        // company
        row[3] || "대기",     // status
        i + 2                // realIdx
      ])
      .filter((person, i) => selectedCustomerIdxs.includes(i) && person[3] !== '완료');

    if (targets.length === 0) return alert("발송 대상을 선택해 주세요.");
    if (!confirm(`${targets.length}명에게 메일을 발송할까요?`)) return;

    setIsSending(true);
    
    // ✅ [수정] ccAddress를 함께 전송
    const res = await fetch('/api/send-bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        subject, 
        htmlContent: content, 
        attachmentIds: selectedFileIds, 
        recipients: targets,
        ccAddress: ccAddress 
      })
    });

    if (res.ok) { 
        alert("성공적으로 발송되었습니다!"); 
        window.location.reload(); 
    } else { 
        const errData = await res.json();
        alert(`발송 실패: ${errData.error}`); 
    }
    setIsSending(false);
  };

  if (!session) return <div className="p-20 text-center"><button onClick={() => signIn("google")} className="p-4 border font-bold">로그인이 필요합니다</button></div>;

  return (
    <div className="flex h-screen bg-white">
      <div className="flex-1 p-10 overflow-y-auto border-r">
        <header className="flex justify-between items-center mb-8">
          <h1 className="text-2xl font-black text-blue-600 italic">MailFlow Pro</h1>
          <button onClick={() => signOut()} className="text-gray-400 text-sm underline">로그아웃</button>
        </header>
        
        <div className="space-y-4 mb-10">
          {/* 제목 입력 */}
          <input 
            className="w-full text-xl p-2 border-b font-bold outline-none" 
            placeholder="메일 제목을 입력하세요"
            value={subject} 
            onChange={e => setSubject(e.target.value)} 
          />
          
          {/* ✅ [추가] 참조(CC) 입력칸 (제목 바로 아래) */}
          <input 
            className="w-full text-sm p-2 border-b text-gray-600 outline-none focus:border-blue-500" 
            placeholder="참조 (CC) - 여러 명일 경우 콤마(,)로 구분 (예: boss@company.com)"
            value={ccAddress} 
            onChange={e => setCcAddress(e.target.value)} 
          />

          <div className="h-80 mb-14">
            <ReactQuill theme="snow" value={content} onChange={setContent} className="h-full" placeholder="{{회사명}} {{성함}} 입력시 자동치환" />
          </div>
        </div>

        <div className="border rounded-xl overflow-hidden shadow-sm">
          <table className="w-full text-left">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="p-4 w-10"><input type="checkbox" onChange={e => setSelectedCustomerIdxs(e.target.checked ? customers.slice(1).map((_, i) => i) : [])} /></th>
                <th className="p-4 font-bold">성함</th><th className="p-4 font-bold">이메일</th><th className="p-4 font-bold">회사명</th><th className="p-4 text-center font-bold">상태</th>
              </tr>
            </thead>
            <tbody>
              {customers.slice(1).map((row, i) => (
                <tr key={i} className={`border-b ${selectedCustomerIdxs.includes(i) ? 'bg-blue-50' : ''}`}>
                  <td className="p-4 text-center"><input type="checkbox" checked={selectedCustomerIdxs.includes(i)} disabled={row[3] === '완료'} onChange={() => setSelectedCustomerIdxs(prev => prev.includes(i) ? prev.filter(x => x !== i) : [...prev, i])} /></td>
                  <td className="p-4">{row[0]}</td><td className="p-4 text-gray-500">{row[1]}</td>
                  <td className="p-4 text-gray-500">{row[2]}</td>
                  <td className="p-4 text-center"><span className="px-2 py-1 rounded-full text-[10px] bg-gray-100">{row[3] || '대기'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-8 flex justify-between items-center bg-gray-50 p-6 rounded-xl">
          <button onClick={handleBulkSend} disabled={isSending} className="bg-blue-600 text-white px-8 py-4 rounded-xl font-bold w-full shadow-lg">
            {isSending ? "발송 중..." : `${selectedCustomerIdxs.length}명에게 일괄 발송 시작`}
          </button>
        </div>
      </div>

      <aside className="w-80 p-8 overflow-y-auto bg-gray-50/50 border-l flex flex-col">
        <div className="flex justify-between items-center mb-6">
          <h3 className="font-bold text-gray-700 font-bold mb-6 flex items-center gap-2">📎 첨부파일 선택</h3>
          {currentFolderId !== ROOT_FOLDER_ID && (
            <button onClick={goBack} className="text-xs font-bold text-blue-600">뒤로가기</button>
          )}
        </div>
        <div className="space-y-3">
          {(Array.isArray(driveFiles) ? driveFiles : []).map((f) => {
            const isFolder = f.mimeType === 'application/vnd.google-apps.folder';
            return (
              <div key={f.id}>
                {isFolder ? (
                  <button onClick={() => handleFolderClick(f.id)} className="w-full flex items-center p-3 rounded-lg bg-white border border-gray-100 hover:bg-yellow-50 text-left">
                    <span className="mr-2">📁</span>
                    <span className="text-sm font-semibold truncate flex-1">{f.name}</span>
                  </button>
                ) : (
                  <label className={`flex items-center p-3 rounded-lg border cursor-pointer transition ${selectedFileIds.includes(f.id) ? "border-blue-500 bg-blue-50" : "bg-white border-gray-100"}`}>
                    <input type="checkbox" className="mr-3 w-4 h-4" checked={selectedFileIds.includes(f.id)} onChange={() => toggleFileSelection(f.id)} />
                    <span className="mr-2">📄</span>
                    <span className="text-sm truncate flex-1">{f.name}</span>
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}