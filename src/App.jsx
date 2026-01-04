import React, { useState, useEffect } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getFirestore, collection, addDoc, updateDoc, deleteDoc,
  doc, onSnapshot, query, orderBy, serverTimestamp 
} from 'firebase/firestore';
import { 
  getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken 
} from 'firebase/auth';
import { 
  Search, Plus, CheckCircle, Clock, 
  UserCheck, Calendar, Users, FileText,
  Edit, Trash2, X, Settings, Save, ArrowLeft, GraduationCap
} from 'lucide-react';

// --- Firebase 初始化設定 ---
let firebaseConfig;

// 🟢 正式部署時：請將您的 Firebase 設定貼在下方
firebaseConfig = {
  apiKey: "AIzaSyASQlbXFYWeLQhTbxcFPx1mhRVpplVinkw",
  authDomain: "studentmakeups.firebaseapp.com",
  projectId: "studentmakeups",
  storageBucket: "studentmakeups.firebasestorage.app",
  messagingSenderId: "1034825081960",
  appId: "1:1034825081960:web:54176fb99a92c09b8f87dd",
  measurementId: "G-RR87SWBQY0"
};

// 🔵 預覽模式
if (!firebaseConfig) {
  try {
    firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
  } catch (e) {
    console.error("Firebase config not found.");
  }
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

// 🇹🇼 民國年轉換工具函數
const toROCDate = (isoDate) => {
  if (!isoDate) return '';
  try {
    const [year, month, day] = isoDate.split('-');
    const rocYear = parseInt(year) - 1911;
    return `${rocYear}/${month}/${day}`;
  } catch (e) {
    return isoDate;
  }
};

// 🇹🇼 取得民國年份提示
const getROCYearHint = (isoDate) => {
  if (!isoDate) return '';
  const year = parseInt(isoDate.split('-')[0]);
  return `(民國 ${year - 1911} 年)`;
};

export default function AttendanceApp() {
  const [user, setUser] = useState(null);
  const [records, setRecords] = useState([]);
  const [presets, setPresets] = useState([]); // 班級預設值
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // 畫面狀態
  const [view, setView] = useState('list'); // 'list', 'form', 'settings'
  const [editingId, setEditingId] = useState(null);

  // 表單資料
  const [formData, setFormData] = useState({
    studentNameCH: '',
    studentNameEN: '',
    className: '',
    teacherName: '', 
    termStart: '', 
    termEnd: '',   
    absentDate: ''
  });

  // 班級設定表單資料
  const [presetForm, setPresetForm] = useState({
    name: '',
    teacher: '', 
    start: '',
    end: ''
  });

  // 核銷狀態 (修正為物件以包含日期與時間)
  const [verifyingId, setVerifyingId] = useState(null);
  const [verifyData, setVerifyData] = useState({
    date: '',
    time: '',
    name: ''
  });

  // 1. 驗證與登入
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (firebaseConfig && firebaseConfig.apiKey && !firebaseConfig.apiKey.includes("您的")) {
           await signInAnonymously(auth);
        } else if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token); 
        } else {
          await signInAnonymously(auth);
        }
      } catch (error) {
        console.error("Auth Error:", error);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (u) => setUser(u));
    return () => unsubscribe();
  }, []);

  // 2. 監聽資料變更 (缺課紀錄 & 班級設定)
  useEffect(() => {
    if (!user) return;

    const getCollectionPath = (collectionName) => {
      if (typeof __app_id !== 'undefined') {
        return collection(db, 'artifacts', appId, 'public', 'data', collectionName);
      } else {
        return collection(db, collectionName);
      }
    };

    const recordsQ = query(getCollectionPath('attendance_records'), orderBy('timestamp', 'desc'));
    const unsubRecords = onSnapshot(recordsQ, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setRecords(data);
      setLoading(false);
    });

    const presetsQ = query(getCollectionPath('class_presets'), orderBy('name', 'asc'));
    const unsubPresets = onSnapshot(presetsQ, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setPresets(data);
    });

    return () => {
      unsubRecords();
      unsubPresets();
    };
  }, [user]);

  // 重置表單
  const resetForm = () => {
    setFormData({
      studentNameCH: '',
      studentNameEN: '',
      className: '',
      teacherName: '',
      termStart: '',
      termEnd: '',
      absentDate: ''
    });
    setEditingId(null);
    setView('list');
  };

  // 進入編輯模式
  const handleEditClick = (record) => {
    setFormData({
      studentNameCH: record.studentNameCH,
      studentNameEN: record.studentNameEN,
      className: record.className,
      teacherName: record.teacherName || '',
      termStart: record.termStart || '',
      termEnd: record.termEnd || '',
      absentDate: record.absentDate
    });
    setEditingId(record.id);
    setView('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // 刪除紀錄
  const handleDeleteClick = async (id, name) => {
    if (!window.confirm(`確定要刪除 ${name} 的這筆紀錄嗎？`)) return;
    try {
      const collectionPath = typeof __app_id !== 'undefined' 
        ? ['artifacts', appId, 'public', 'data', 'attendance_records'] 
        : ['attendance_records'];
      
      const docRef = doc(db, ...collectionPath, id);
      await deleteDoc(docRef);
    } catch (err) {
      alert("刪除失敗：" + err.message);
    }
  };

  // 提交缺課紀錄
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!user) return;

    try {
      const collectionPath = typeof __app_id !== 'undefined' 
        ? ['artifacts', appId, 'public', 'data', 'attendance_records'] 
        : ['attendance_records'];

      if (editingId) {
        // 更新
        const docRef = doc(db, ...collectionPath, editingId);
        await updateDoc(docRef, { ...formData });
        alert("更新成功！");
      } else {
        // 新增
        const colRef = collection(db, ...collectionPath);
        await addDoc(colRef, {
          ...formData,
          makeupDate: null,
          makeupTime: null, // 新增欄位
          verifier: null,
          status: 'pending',
          timestamp: serverTimestamp()
        });
      }
      resetForm();
    } catch (err) {
      alert("儲存失敗：" + err.message);
    }
  };

  // 快速帶入班級設定
  const handlePresetChange = (e) => {
    const selectedId = e.target.value;
    if (!selectedId) return;
    
    const preset = presets.find(p => p.id === selectedId);
    if (preset) {
      setFormData(prev => ({
        ...prev,
        className: preset.name,
        teacherName: preset.teacher || '', 
        termStart: preset.start,
        termEnd: preset.end
      }));
    }
  };

  // --- 班級設定相關功能 ---
  const handleAddPreset = async (e) => {
    e.preventDefault();
    try {
      const collectionPath = typeof __app_id !== 'undefined' 
        ? ['artifacts', appId, 'public', 'data', 'class_presets'] 
        : ['class_presets'];
        
      const colRef = collection(db, ...collectionPath);
      await addDoc(colRef, {
        ...presetForm,
        timestamp: serverTimestamp()
      });
      setPresetForm({ name: '', teacher: '', start: '', end: '' }); 
    } catch (err) {
      alert("新增設定失敗：" + err.message);
    }
  };

  const handleDeletePreset = async (id) => {
    if(!window.confirm("確定刪除此班級設定？")) return;
    try {
      const collectionPath = typeof __app_id !== 'undefined' 
        ? ['artifacts', appId, 'public', 'data', 'class_presets'] 
        : ['class_presets'];
      const docRef = doc(db, ...collectionPath, id);
      await deleteDoc(docRef);
    } catch (err) {
      alert("刪除失敗");
    }
  };

  // 啟動核銷模式 (初始化日期時間)
  const startVerify = (recordId) => {
    const now = new Date();
    // 取得當地日期字串 (YYYY-MM-DD) - 注意時區偏移
    const offset = now.getTimezoneOffset() * 60000;
    const localISODate = new Date(now - offset).toISOString().split('T')[0];
    
    // 取得時間字串 (HH:MM)
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    
    setVerifyingId(recordId);
    setVerifyData({
        date: localISODate,
        time: `${hours}:${minutes}`,
        name: ''
    });
  };

  // 提交核銷補課
  const handleVerify = async (recordId) => {
    if (!verifyData.name.trim() || !verifyData.date || !verifyData.time) {
      alert("請完整填寫補課日期、時間與核銷人員");
      return;
    }
    try {
      const collectionPath = typeof __app_id !== 'undefined' 
        ? ['artifacts', appId, 'public', 'data', 'attendance_records'] 
        : ['attendance_records'];
      const docRef = doc(db, ...collectionPath, recordId);
      
      await updateDoc(docRef, {
        makeupDate: verifyData.date,
        makeupTime: verifyData.time,
        verifier: verifyData.name,
        status: 'done'
      });
      setVerifyingId(null);
      setVerifyData({ date: '', time: '', name: '' });
    } catch (err) {
      alert("更新失敗：" + err.message);
    }
  };

  const filteredRecords = records.filter(r => 
    r.studentNameCH.includes(searchTerm) || 
    r.studentNameEN.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.className.includes(searchTerm) ||
    (r.teacherName && r.teacherName.includes(searchTerm))
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  // --- 頁面：班級設定管理 ---
  if (view === 'settings') {
    return (
      <div className="min-h-screen bg-gray-100 p-4 font-sans text-gray-800">
        <div className="max-w-5xl mx-auto bg-white rounded-xl shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Settings className="text-gray-600" /> 班級與預設老師管理
            </h2>
            <button 
              onClick={() => setView('list')}
              className="flex items-center gap-1 text-gray-500 hover:text-gray-800 px-3 py-1 rounded border hover:bg-gray-50"
            >
              <ArrowLeft size={16} /> 返回列表
            </button>
          </div>

          <div className="bg-blue-50 p-4 rounded-lg mb-6 text-sm text-blue-700">
            💡 在此設定班級名稱、預設老師與期限。登記缺課時，選取班級即可自動帶入所有資料。
          </div>

          <form onSubmit={handleAddPreset} className="flex flex-col md:flex-row gap-3 items-end bg-gray-50 p-4 rounded-lg border border-gray-200 mb-6">
            <div className="w-full md:w-1/4">
              <label className="block text-xs text-gray-500 mb-1">班級名稱 (例如: E3c 113春)</label>
              <input 
                required
                className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200 outline-none"
                placeholder="輸入班級名稱..."
                value={presetForm.name}
                onChange={e => setPresetForm({...presetForm, name: e.target.value})}
              />
            </div>
            <div className="w-full md:w-1/4">
              <label className="block text-xs text-gray-500 mb-1">預設授課老師</label>
              <input 
                className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200 outline-none"
                placeholder="例如: Teacher Joy"
                value={presetForm.teacher}
                onChange={e => setPresetForm({...presetForm, teacher: e.target.value})}
              />
            </div>
            <div className="w-full md:w-1/4">
              <label className="block text-xs text-gray-500 mb-1">開始日期 {getROCYearHint(presetForm.start)}</label>
              <input 
                type="date" required
                className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200 outline-none"
                value={presetForm.start}
                onChange={e => setPresetForm({...presetForm, start: e.target.value})}
              />
            </div>
            <div className="w-full md:w-1/4">
              <label className="block text-xs text-gray-500 mb-1">結束日期 {getROCYearHint(presetForm.end)}</label>
              <input 
                type="date" required
                className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200 outline-none"
                value={presetForm.end}
                onChange={e => setPresetForm({...presetForm, end: e.target.value})}
              />
            </div>
            <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 whitespace-nowrap flex items-center gap-1">
              <Plus size={16} /> 新增
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-100 text-gray-600 text-sm border-b">
                  <th className="p-3">班級名稱</th>
                  <th className="p-3">預設老師</th>
                  <th className="p-3">期限開始</th>
                  <th className="p-3">期限結束</th>
                  <th className="p-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {presets.length === 0 ? (
                  <tr><td colSpan="5" className="p-4 text-center text-gray-400">目前沒有設定，請上方新增。</td></tr>
                ) : (
                  presets.map(p => (
                    <tr key={p.id} className="hover:bg-gray-50">
                      <td className="p-3 font-medium">{p.name}</td>
                      <td className="p-3 text-gray-800">{p.teacher || '-'}</td>
                      <td className="p-3 text-gray-600 font-mono">{toROCDate(p.start)}</td>
                      <td className="p-3 text-gray-600 font-mono">{toROCDate(p.end)}</td>
                      <td className="p-3 text-right">
                        <button 
                          onClick={() => handleDeletePreset(p.id)}
                          className="text-red-500 hover:bg-red-50 p-1.5 rounded transition"
                          title="刪除"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // --- 頁面：新增/編輯缺課表單 ---
  if (view === 'form') {
    return (
      <div className="min-h-screen bg-gray-100 p-4 font-sans text-gray-800 flex items-center justify-center">
        <div className="w-full max-w-4xl bg-white rounded-xl shadow-md p-6 border-t-4 border-blue-500">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-xl font-bold flex items-center gap-2">
              {editingId ? <Edit size={24} className="text-blue-600"/> : <FileText size={24} className="text-blue-600"/>}
              {editingId ? '編輯缺課紀錄' : '登記新缺課'}
            </h3>
            <button onClick={resetForm} className="text-gray-400 hover:text-gray-600">
              <X size={24} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="md:col-span-2 bg-blue-50 p-3 rounded border border-blue-100 flex flex-col sm:flex-row items-center gap-3">
              <label className="text-sm font-bold text-blue-800 whitespace-nowrap">✨ 快速帶入設定：</label>
              <select 
                className="flex-1 w-full border border-blue-200 rounded p-2 text-sm focus:ring-2 focus:ring-blue-300 outline-none bg-white"
                onChange={handlePresetChange}
                defaultValue=""
              >
                <option value="" disabled>-- 選擇班級以自動填入老師與日期 --</option>
                {presets.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.teacher ? `(${p.teacher})` : ''}
                  </option>
                ))}
              </select>
              <span className="text-xs text-blue-400 hidden sm:inline">選取後可手動修改</span>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">學生中文姓名</label>
                <input 
                  required placeholder="例如: 王小明"
                  className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200 outline-none"
                  value={formData.studentNameCH}
                  onChange={e => setFormData({...formData, studentNameCH: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">學生英文姓名</label>
                <input 
                  required placeholder="例如: Jay Wang"
                  className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200 outline-none"
                  value={formData.studentNameEN}
                  onChange={e => setFormData({...formData, studentNameEN: e.target.value})}
                />
              </div>
              <div className="flex gap-3">
                <div className="flex-1">
                  <label className="block text-sm font-medium text-gray-700 mb-1">班級名稱</label>
                  <input 
                    required placeholder="例如: E3c"
                    className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200 outline-none"
                    value={formData.className}
                    onChange={e => setFormData({...formData, className: e.target.value})}
                  />
                </div>
                <div className="flex-1">
                  <label className="block text-sm font-medium text-gray-700 mb-1">授課老師</label>
                  <input 
                    placeholder="Teacher Joy"
                    className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200 outline-none"
                    value={formData.teacherName}
                    onChange={e => setFormData({...formData, teacherName: e.target.value})}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4">
               <div className="bg-gray-50 p-3 rounded border border-gray-200">
                <label className="block text-xs font-bold text-gray-500 mb-2">課程期限 (民國年)</label>
                <div className="flex gap-2">
                  <div className="w-full">
                    <input type="date" className="w-full border p-2 rounded text-sm"
                      value={formData.termStart}
                      onChange={e => setFormData({...formData, termStart: e.target.value})}
                    />
                    <span className="text-xs text-blue-500 mt-1 block">{getROCYearHint(formData.termStart)}</span>
                  </div>
                  <span className="text-gray-400 self-center pb-5">~</span>
                  <div className="w-full">
                    <input type="date" className="w-full border p-2 rounded text-sm"
                      value={formData.termEnd}
                      onChange={e => setFormData({...formData, termEnd: e.target.value})}
                    />
                     <span className="text-xs text-blue-500 mt-1 block">{getROCYearHint(formData.termEnd)}</span>
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">缺課日期 {getROCYearHint(formData.absentDate)}</label>
                <input type="date" required className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200"
                  value={formData.absentDate}
                  onChange={e => setFormData({...formData, absentDate: e.target.value})}
                />
              </div>
            </div>

            <div className="md:col-span-2 flex justify-end gap-3 pt-4 border-t border-gray-100">
               <button type="button" onClick={resetForm} className="px-6 py-2 rounded border hover:bg-gray-50 text-gray-600">取消</button>
               <button type="submit" className="bg-blue-600 text-white px-8 py-2 rounded hover:bg-blue-700 font-medium flex items-center gap-2">
                 <Save size={18} /> 儲存
               </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // --- 頁面：列表清單 (預設) ---
  return (
    <div className="min-h-screen bg-gray-100 p-4 font-sans text-gray-800">
      <div className="max-w-6xl mx-auto">
        
        {/* Header */}
        <div className="bg-white rounded-xl shadow-sm p-6 mb-6 border border-gray-100 flex flex-col md:flex-row justify-between items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
              <Users className="text-blue-600" />
              學生缺課補課管理系統
            </h1>
            <p className="text-gray-500 text-sm mt-1">即時追蹤缺勤與補課進度</p>
          </div>
          <div className="flex gap-2">
            <button 
              onClick={() => setView('settings')}
              className="bg-white border border-gray-300 text-gray-600 px-4 py-2.5 rounded-lg flex items-center gap-2 hover:bg-gray-50 transition font-medium"
            >
              <Settings size={18} /> 班級/老師設定
            </button>
            <button 
              onClick={() => setView('form')}
              className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg flex items-center gap-2 transition shadow-sm font-medium"
            >
              <Plus size={18} /> 新增紀錄
            </button>
          </div>
        </div>

        {/* 搜尋與統計 */}
        <div className="flex flex-col sm:flex-row justify-between items-center mb-4 gap-4">
          <div className="relative w-full sm:w-96">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
            <input 
              type="text" 
              placeholder="搜尋姓名、班級或老師..." 
              className="w-full pl-10 pr-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-200 outline-none bg-white"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex gap-3 text-sm font-medium">
            <span className="bg-red-50 text-red-600 px-3 py-1 rounded-full border border-red-100 flex items-center gap-1">
              <Clock size={14} /> 待補課: {records.filter(r => r.status === 'pending').length}
            </span>
            <span className="bg-green-50 text-green-600 px-3 py-1 rounded-full border border-green-100 flex items-center gap-1">
              <CheckCircle size={14} /> 已結案: {records.filter(r => r.status === 'done').length}
            </span>
          </div>
        </div>

        {/* 資料表格 */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-visible">
          <div className="overflow-x-visible">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-gray-600 text-sm border-b">
                  <th className="p-4 font-semibold">狀態</th>
                  <th className="p-4 font-semibold">學生姓名</th>
                  <th className="p-4 font-semibold">班級/老師/期限</th>
                  <th className="p-4 font-semibold">缺課資訊</th>
                  <th className="p-4 font-semibold">補課與核銷</th>
                  <th className="p-4 font-semibold text-right w-48">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 relative">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="p-8 text-center text-gray-400">
                      沒有找到相關紀錄，請點擊上方按鈕新增。
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((record) => (
                    <tr key={record.id} className="hover:bg-blue-50/50 transition group relative">
                      <td className="p-4">
                        {record.status === 'done' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-green-100 text-green-700">
                            <CheckCircle size={12} /> 已結案
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-red-100 text-red-700">
                            <Clock size={12} /> 待補課
                          </span>
                        )}
                      </td>
                      <td className="p-4">
                        <div className="font-bold text-gray-800">{record.studentNameCH}</div>
                        <div className="text-xs text-gray-500 font-medium">{record.studentNameEN}</div>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="bg-gray-100 text-gray-800 px-2 py-0.5 rounded text-sm font-bold">
                            {record.className}
                          </span>
                          {record.teacherName && (
                            <span className="text-sm text-gray-600 flex items-center gap-1">
                              <GraduationCap size={14}/> {record.teacherName}
                            </span>
                          )}
                        </div>
                        {(record.termStart || record.termEnd) && (
                          <div className="text-xs text-gray-400 flex items-center gap-1 font-mono">
                            <span>期限:</span>
                            {toROCDate(record.termStart) || '?'} ~ {toROCDate(record.termEnd) || '?'}
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-sm text-gray-600">
                        <div className="flex items-center gap-2 text-red-500">
                          <Calendar size={14}/>
                          <span className="text-xs text-red-400">缺席:</span> <span className="font-mono">{toROCDate(record.absentDate)}</span>
                        </div>
                      </td>
                      <td className="p-4 text-sm">
                        {record.status === 'done' ? (
                          <div className="flex flex-col gap-1">
                            <div className="font-medium text-green-700 flex items-center gap-1">
                              <Calendar size={14}/> <span className="font-mono">{toROCDate(record.makeupDate)}</span>
                              {record.makeupTime && <span className="font-mono text-xs bg-green-50 px-1 rounded">{record.makeupTime}</span>}
                            </div>
                            <div className="text-xs text-gray-500 flex items-center gap-1">
                              <UserCheck size={14}/> 核銷: {record.verifier}
                            </div>
                          </div>
                        ) : (
                          <span className="text-gray-400 text-xs italic">尚未補課</span>
                        )}
                      </td>
                      <td className="p-4 text-right">
                        {record.status === 'pending' && verifyingId === record.id ? (
                          // 完整的補課登記表單
                          <div className="flex flex-col gap-2 animate-fade-in bg-white p-4 rounded-lg shadow-xl border border-blue-200 absolute right-4 z-50 w-72 text-left top-2">
                             <div className="flex justify-between items-center border-b pb-2 mb-1">
                               <h4 className="text-sm font-bold text-gray-700">登記補課資訊</h4>
                               <button onClick={() => setVerifyingId(null)} className="text-gray-400 hover:text-gray-600"><X size={16}/></button>
                             </div>
                             
                             <div>
                                <label className="text-xs text-gray-500 font-bold mb-1 block">補課日期 {getROCYearHint(verifyData.date)}</label>
                                <input type="date" className="w-full border p-1.5 rounded text-sm focus:ring-2 focus:ring-blue-100 outline-none" 
                                  value={verifyData.date} onChange={(e) => setVerifyData({...verifyData, date: e.target.value})} />
                             </div>
                             
                             <div>
                                <label className="text-xs text-gray-500 font-bold mb-1 block">補課時間</label>
                                <input type="time" className="w-full border p-1.5 rounded text-sm focus:ring-2 focus:ring-blue-100 outline-none" 
                                  value={verifyData.time} onChange={(e) => setVerifyData({...verifyData, time: e.target.value})} />
                             </div>
                             
                             <div>
                                <label className="text-xs text-gray-500 font-bold mb-1 block">核銷人員 (簽名)</label>
                                <input type="text" className="w-full border p-1.5 rounded text-sm focus:ring-2 focus:ring-blue-100 outline-none" placeholder="例如: Admin"
                                  value={verifyData.name} onChange={(e) => setVerifyData({...verifyData, name: e.target.value})} autoFocus/>
                             </div>

                             <div className="flex justify-end gap-2 mt-2 pt-2 border-t">
                               <button 
                                 onClick={() => setVerifyingId(null)}
                                 className="px-3 py-1.5 text-xs border rounded hover:bg-gray-50 text-gray-600"
                               >
                                 取消
                               </button>
                               <button 
                                 onClick={() => handleVerify(record.id)}
                                 className="px-4 py-1.5 text-xs bg-green-600 text-white rounded hover:bg-green-700 shadow-sm font-medium"
                               >
                                 確認核銷
                               </button>
                             </div>
                          </div>
                        ) : (
                          <div className="flex justify-end gap-2">
                            {record.status === 'pending' && (
                              <button 
                                onClick={() => startVerify(record.id)}
                                className="border border-blue-600 text-blue-600 px-3 py-1.5 rounded text-sm hover:bg-blue-600 hover:text-white transition shadow-sm font-medium"
                                title="登記補課"
                              >
                                登記補課
                              </button>
                            )}
                            <button 
                              onClick={() => handleEditClick(record)}
                              className="bg-gray-100 text-gray-600 p-1.5 rounded hover:bg-gray-200 transition"
                              title="編輯資料"
                            >
                              <Edit size={16} />
                            </button>
                            <button 
                              onClick={() => handleDeleteClick(record.id, record.studentNameCH)}
                              className="bg-gray-100 text-red-500 p-1.5 rounded hover:bg-red-50 hover:text-red-600 transition"
                              title="刪除紀錄"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}