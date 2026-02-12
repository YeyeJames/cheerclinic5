
import React, { useState, useMemo } from 'react';
import { format, addDays, startOfWeek, endOfWeek, eachDayOfInterval, isSameDay, parseISO, isToday, startOfMonth, endOfMonth } from 'date-fns';
import { zhTW } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Plus, Pencil, Trash2, DoorOpen, Save, CheckCircle, RotateCcw, AlertTriangle, Calendar as CalendarIcon, Filter } from 'lucide-react';
import { Appointment, Therapist, Treatment, ScheduleItem, User } from '../types';
import { Modal } from './ui/Modal';

interface ScheduleViewProps {
  currentUser: User;
  therapists: Therapist[];
  treatments: Treatment[];
  appointments: Appointment[];
  onSave: (appointments: Appointment[], logInfo?: { action: string, details: string }) => void;
}

const CLINIC_ROOMS = ['二診', '3-1', '3-2', '3-3', 'rTMS室'];

export const ScheduleView: React.FC<ScheduleViewProps> = ({ currentUser, therapists, treatments, appointments, onSave }) => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('day');
  const [filterTherapistId, setFilterTherapistId] = useState<string>(
    (currentUser.role === 'Therapist' && currentUser.linkedTherapistId) ? currentUser.linkedTherapistId : 'all'
  );

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<Appointment | null>(null);
  const [conflictData, setConflictData] = useState<any>(null);

  const canEdit = currentUser.role !== 'Therapist';

  // --- Data Logic ---
  const getTherapist = (id: string) => therapists.find(t => t.id === id);
  const getTreatment = (id: string) => treatments.find(t => t.id === id);

  const [newAppt, setNewAppt] = useState({
    patientName: '',
    therapistId: '',
    treatmentId: '',
    time: '09:00',
    date: format(new Date(), 'yyyy-MM-dd'),
    room: '3-1',
    notes: ''
  });

  const displayAppointments = useMemo(() => {
    let filtered = appointments;
    if (filterTherapistId !== 'all') {
      filtered = filtered.filter(a => a.therapistId === filterTherapistId);
    }
    return filtered.sort((a, b) => a.time.localeCompare(b.time));
  }, [appointments, filterTherapistId]);

  const dailyItems = useMemo(() => {
    const dayAppts = displayAppointments.filter(a => isSameDay(parseISO(a.date), currentDate));
    const items: ScheduleItem[] = [];
    const processedIds = new Set<string>();

    dayAppts.forEach(appt => {
      if (processedIds.has(appt.id)) return;
      const treatment = getTreatment(appt.treatmentId);
      
      if (treatment?.isGroupTherapy) {
        const members = dayAppts.filter(m => 
          m.time === appt.time && 
          m.therapistId === appt.therapistId && 
          m.treatmentId === appt.treatmentId
        );
        items.push({
          type: 'group',
          time: appt.time,
          therapistId: appt.therapistId,
          treatmentId: appt.treatmentId,
          room: appt.room,
          appointments: members
        });
        members.forEach(m => processedIds.add(m.id));
      } else {
        items.push({ type: 'single', appointment: appt });
        processedIds.add(appt.id);
      }
    });
    return items;
  }, [displayAppointments, currentDate, treatments]);

  // --- Handlers ---
  const handleNavigate = (direction: number) => {
    if (viewMode === 'day') setCurrentDate(addDays(currentDate, direction));
    else if (viewMode === 'week') setCurrentDate(addDays(currentDate, direction * 7));
    else setCurrentDate(addDays(currentDate, direction * 30));
  };

  const checkConflicts = (date: string, time: string, therapistId: string, room: string, excludeId?: string) => {
    const activeAppts = appointments.filter(a => a.date === date && a.time === time && a.status !== 'Cancelled' && a.id !== excludeId);
    const tConflict = activeAppts.find(a => a.therapistId === therapistId);
    if (tConflict) return { message: `該治療師已在 ${time} 安排了個案` };
    const rConflict = activeAppts.find(a => a.room === room && a.therapistId !== therapistId);
    if (rConflict) return { message: `診間 (${room}) 已被佔用` };
    return null;
  };

  const handleSaveNew = () => {
    const tr = getTreatment(newAppt.treatmentId);
    if (!tr) return;

    const conflict = checkConflicts(newAppt.date, newAppt.time, newAppt.therapistId, newAppt.room);
    const execute = () => {
        const appt: Appointment = {
            id: Date.now().toString(),
            patientName: newAppt.patientName,
            therapistId: newAppt.therapistId,
            treatmentId: newAppt.treatmentId,
            date: newAppt.date,
            time: newAppt.time,
            status: 'Scheduled',
            priceSnapshot: tr.patientPrice,
            wageSnapshot: tr.therapistFee,
            room: newAppt.room,
            notes: newAppt.notes
        };
        onSave([...appointments, appt], { action: '新增預約', details: `${appt.patientName} (${appt.date})` });
        setIsAddModalOpen(false);
        setConflictData(null);
    };

    if (conflict) {
        setConflictData({ ...conflict, onForce: execute, onCancel: () => setConflictData(null) });
        return;
    }
    execute();
  };

  const handleEditSave = () => {
    if (!editingAppt) return;
    onSave(appointments.map(a => a.id === editingAppt.id ? editingAppt : a), { action: '修改預約', details: editingAppt.patientName });
    setIsEditModalOpen(false);
  };

  const handleDelete = (id: string) => {
    const appt = appointments.find(a => a.id === id);
    if (window.confirm(`確定要刪除 ${appt?.patientName} 的預約嗎？`)) {
        onSave(appointments.filter(a => a.id !== id), { action: '刪除預約', details: appt?.patientName || '' });
        return true;
    }
    return false;
  };

  const handleStatusChange = (id: string, status: Appointment['status']) => {
    onSave(appointments.map(a => a.id === id ? { ...a, status } : a), { action: '狀態變更', details: `ID ${id} -> ${status}` });
  };

  const StatusBadge = ({ status }: { status: string }) => {
    const styles: any = {
      Scheduled: 'bg-blue-50 text-blue-600 border-blue-100',
      Completed: 'bg-green-50 text-green-600 border-green-100',
      Cancelled: 'bg-red-50 text-red-600 border-red-100',
      NoShow: 'bg-gray-50 text-gray-500 border-gray-100'
    };
    const labels: any = { Scheduled: '預約中', Completed: '已報到', Cancelled: '取消', NoShow: '未到' };
    return <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${styles[status]}`}>{labels[status]}</span>;
  };

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-col lg:flex-row justify-between items-center gap-4 bg-white/50 p-4 rounded-3xl border border-stone-100 shadow-sm">
        <div className="flex items-center space-x-3">
          <button onClick={() => handleNavigate(-1)} className="p-2 hover:bg-white rounded-xl shadow-sm transition-all"><ChevronLeft className="w-5 h-5 text-stone-600"/></button>
          <div className="text-xl font-black w-48 text-center text-stone-800 flex flex-col">
            <span>{format(currentDate, viewMode === 'day' ? 'MM/dd (eee)' : 'yyyy / MM', { locale: zhTW })}</span>
            {isToday(currentDate) && <span className="text-[10px] text-cheer-orange uppercase tracking-widest font-bold">Today</span>}
          </div>
          <button onClick={() => handleNavigate(1)} className="p-2 hover:bg-white rounded-xl shadow-sm transition-all"><ChevronRight className="w-5 h-5 text-stone-600"/></button>
        </div>

        <div className="flex items-center space-x-4">
          <div className="bg-stone-100 p-1 rounded-2xl flex">
            {['day', 'week', 'month'].map(m => (
              <button 
                key={m} 
                onClick={() => setViewMode(m as any)}
                className={`px-6 py-2 rounded-xl text-sm font-bold transition-all ${viewMode === m ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-400 hover:text-stone-600'}`}
              >
                {m === 'day' ? '日' : m === 'week' ? '週' : '月'}
              </button>
            ))}
          </div>
          
          <div className="flex items-center bg-white border border-stone-200 px-3 py-2 rounded-2xl shadow-sm">
             <Filter className="w-4 h-4 text-stone-300 mr-2" />
             <select 
                value={filterTherapistId} 
                onChange={e => setFilterTherapistId(e.target.value)}
                className="bg-transparent font-bold text-stone-600 outline-none text-sm"
             >
                <option value="all">所有治療師</option>
                {therapists.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
             </select>
          </div>

          {canEdit && (
            <button onClick={() => setIsAddModalOpen(true)} className="bg-stone-800 text-white p-3 rounded-2xl hover:bg-stone-900 shadow-lg shadow-stone-200 transition-all">
              <Plus className="w-6 h-6" />
            </button>
          )}
        </div>
      </div>

      {/* Daily List Content */}
      <div className="space-y-4">
        {dailyItems.length === 0 && (
          <div className="text-center py-32 bg-stone-50/50 rounded-5xl border-2 border-dashed border-stone-100">
             <CalendarIcon className="w-12 h-12 text-stone-200 mx-auto mb-4" />
             <p className="text-stone-300 font-bold text-lg italic">本日暫無預約</p>
          </div>
        )}
        
        {dailyItems.map((item, idx) => {
          if (item.type === 'single') {
            const appt = item.appointment;
            const th = getTherapist(appt.therapistId);
            const tr = getTreatment(appt.treatmentId);
            return (
              <div key={appt.id} className="bg-white p-5 rounded-[2rem] border border-stone-100 shadow-sm flex flex-col md:flex-row justify-between items-center group hover:border-cheer-yellow hover:shadow-xl hover:shadow-cheer-yellow/5 transition-all gap-4">
                <div className="flex items-center space-x-6 w-full">
                  <div className="text-2xl font-black text-stone-800 bg-stone-50 p-4 rounded-3xl w-24 text-center shadow-inner border border-stone-100">{appt.time}</div>
                  <div className="flex-1">
                    <div className="flex items-center space-x-3 mb-1">
                       <h3 className="text-xl font-bold text-stone-800">{appt.patientName}</h3>
                       <StatusBadge status={appt.status} />
                    </div>
                    <div className="text-sm text-stone-400 font-medium flex items-center flex-wrap gap-2">
                       <span className="bg-stone-800/5 text-stone-600 px-2 py-0.5 rounded-lg font-bold">{th?.name}</span>
                       <span className="text-stone-300">•</span>
                       <span className="text-stone-500">{tr?.name}</span>
                       {appt.room && <span className="flex items-center text-[10px] bg-cheer-yellow/10 text-cheer-orange px-2 py-0.5 rounded-full font-black uppercase"><DoorOpen className="w-3 h-3 mr-1"/>{appt.room}</span>}
                    </div>
                  </div>
                </div>
                
                <div className="flex space-x-2 md:opacity-0 group-hover:opacity-100 transition-opacity w-full md:w-auto justify-end">
                   {appt.status === 'Scheduled' && (
                     <button onClick={() => handleStatusChange(appt.id, 'Completed')} className="p-3 bg-green-50 text-green-600 rounded-2xl hover:bg-green-100" title="報到"><CheckCircle className="w-5 h-5"/></button>
                   )}
                   {(appt.status === 'Completed' || appt.status === 'Cancelled') && (
                     <button onClick={() => handleStatusChange(appt.id, 'Scheduled')} className="p-3 bg-stone-50 text-stone-400 rounded-2xl hover:bg-stone-100" title="重設"><RotateCcw className="w-5 h-5"/></button>
                   )}
                   {canEdit && (
                     <button onClick={() => { setEditingAppt(appt); setIsEditModalOpen(true); }} className="p-3 bg-stone-50 text-stone-400 hover:text-stone-800 hover:bg-white hover:shadow-sm rounded-2xl transition-all" title="編輯"><Pencil className="w-5 h-5"/></button>
                   )}
                </div>
              </div>
            );
          } else {
            const tr = getTreatment(item.treatmentId);
            const th = getTherapist(item.therapistId);
            return (
              <div key={idx} className="bg-gradient-to-br from-white to-stone-50 p-6 rounded-[2.5rem] border-2 border-cheer-yellow/30 shadow-md">
                 <div className="flex justify-between items-center mb-6">
                    <div className="flex items-center space-x-4">
                       <div className="bg-cheer-yellow text-stone-800 font-black text-2xl px-5 py-2.5 rounded-3xl shadow-sm">{item.time}</div>
                       <div>
                          <h3 className="font-black text-xl text-stone-800 flex items-center">
                            {tr?.name}
                            <span className="ml-3 text-[10px] bg-stone-800 text-white px-2 py-1 rounded-full uppercase tracking-tighter">Group</span>
                          </h3>
                          <div className="text-sm text-stone-500 font-bold flex items-center mt-1">
                             <div className="w-3 h-3 rounded-full mr-2 shadow-sm" style={{backgroundColor: th?.color}}></div> {th?.name}
                             {item.room && <span className="ml-4 flex items-center opacity-60"><DoorOpen className="w-3 h-3 mr-1"/>{item.room}</span>}
                          </div>
                       </div>
                    </div>
                 </div>
                 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {item.appointments.map(m => (
                      <div key={m.id} className="bg-white p-4 rounded-2xl border border-stone-100 flex justify-between items-center group/item hover:border-cheer-orange hover:shadow-lg transition-all">
                         <div>
                            <span className="font-bold text-stone-700 text-lg">{m.patientName}</span>
                            <div className="mt-1"><StatusBadge status={m.status} /></div>
                         </div>
                         <div className="flex space-x-1 opacity-0 group-hover/item:opacity-100 transition-opacity">
                            {canEdit && <button onClick={() => { setEditingAppt(m); setIsEditModalOpen(true); }} className="p-2 text-stone-300 hover:text-stone-800"><Pencil size={18}/></button>}
                            <button onClick={() => handleStatusChange(m.id, m.status === 'Completed' ? 'Scheduled' : 'Completed')} className={`p-2 ${m.status === 'Completed' ? 'text-green-500' : 'text-stone-300 hover:text-green-400'}`}>
                               {m.status === 'Completed' ? <CheckCircle size={20}/> : <RotateCcw size={20}/>}
                            </button>
                         </div>
                      </div>
                    ))}
                 </div>
              </div>
            );
          }
        })}
      </div>

      {/* Edit Modal with Delete Integration */}
      <Modal isOpen={isEditModalOpen} onClose={() => setIsEditModalOpen(false)} title="編輯預約細節">
         {editingAppt && (
             <div className="space-y-6">
                 <div>
                    <label className="text-[10px] font-black text-stone-300 uppercase tracking-widest block mb-2">個案姓名</label>
                    <input className="w-full bg-stone-50 border-b-2 border-stone-200 focus:border-cheer-orange p-3 font-bold text-xl text-stone-800 outline-none transition-colors" value={editingAppt.patientName} onChange={e => setEditingAppt({...editingAppt, patientName: e.target.value})} />
                 </div>
                 <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="text-[10px] font-black text-stone-300 uppercase tracking-widest block mb-2">治療師</label>
                        <select className="w-full bg-stone-50 border-b-2 border-stone-200 p-3 font-bold outline-none" value={editingAppt.therapistId} onChange={e => setEditingAppt({...editingAppt, therapistId: e.target.value})}>
                            {therapists.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="text-[10px] font-black text-stone-300 uppercase tracking-widest block mb-2">療程項目</label>
                        <select className="w-full bg-stone-50 border-b-2 border-stone-200 p-3 font-bold outline-none" value={editingAppt.treatmentId} onChange={e => setEditingAppt({...editingAppt, treatmentId: e.target.value})}>
                             {treatments.filter(t => t.category === getTherapist(editingAppt.therapistId)?.category).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                    </div>
                 </div>
                 <div className="grid grid-cols-3 gap-4">
                    <input type="date" className="bg-stone-50 p-3 rounded-2xl font-bold outline-none border border-stone-100" value={editingAppt.date} onChange={e => setEditingAppt({...editingAppt, date: e.target.value})} />
                    <input type="time" className="bg-stone-50 p-3 rounded-2xl font-bold outline-none border border-stone-100" value={editingAppt.time} onChange={e => setEditingAppt({...editingAppt, time: e.target.value})} />
                    <select className="bg-stone-50 p-3 rounded-2xl font-bold outline-none border border-stone-100" value={editingAppt.room || '3-1'} onChange={e => setEditingAppt({...editingAppt, room: e.target.value})}>
                        {CLINIC_ROOMS.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                 </div>
                 <textarea className="w-full bg-stone-50 p-4 rounded-3xl outline-none h-28 resize-none text-sm border border-stone-100" placeholder="增加備註..." value={editingAppt.notes || ''} onChange={e => setEditingAppt({...editingAppt, notes: e.target.value})} />
                 
                 <div className="flex gap-4 pt-4 border-t border-stone-100">
                    <button onClick={() => { if(handleDelete(editingAppt.id)) setIsEditModalOpen(false); }} className="flex-1 bg-red-50 text-red-500 py-4 rounded-3xl font-bold flex items-center justify-center hover:bg-red-100 transition-colors">
                        <Trash2 className="w-5 h-5 mr-2" /> 刪除預約
                    </button>
                    <button onClick={handleEditSave} className="flex-[2] bg-stone-800 text-white py-4 rounded-3xl font-bold flex items-center justify-center hover:bg-stone-900 shadow-xl shadow-stone-200 transition-colors">
                        <Save className="w-5 h-5 mr-2" /> 儲存變更
                    </button>
                 </div>
             </div>
         )}
      </Modal>

      {/* Add Modal */}
      <Modal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} title="預約新個案">
          <div className="space-y-6">
              <input className="w-full bg-stone-50 p-4 rounded-3xl font-black text-xl text-stone-800 outline-none border border-stone-100" placeholder="個案姓名" value={newAppt.patientName} onChange={e => setNewAppt({...newAppt, patientName: e.target.value})} />
              <div className="grid grid-cols-2 gap-4">
                <select className="bg-stone-50 p-4 rounded-3xl outline-none font-bold border border-stone-100" value={newAppt.therapistId} onChange={e => setNewAppt({...newAppt, therapistId: e.target.value})}>
                    <option value="">選擇治療師</option>
                    {therapists.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <select className="bg-stone-50 p-4 rounded-3xl outline-none font-bold border border-stone-100" value={newAppt.treatmentId} onChange={e => setNewAppt({...newAppt, treatmentId: e.target.value})} disabled={!newAppt.therapistId}>
                    <option value="">選擇療程</option>
                    {treatments.filter(t => t.category === getTherapist(newAppt.therapistId)?.category).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-4">
                 <input type="date" className="bg-stone-50 p-4 rounded-3xl outline-none font-bold border border-stone-100" value={newAppt.date} onChange={e => setNewAppt({...newAppt, date: e.target.value})} />
                 <input type="time" className="bg-stone-50 p-4 rounded-3xl outline-none font-bold border border-stone-100" value={newAppt.time} onChange={e => setNewAppt({...newAppt, time: e.target.value})} />
                 <select className="bg-stone-50 p-4 rounded-3xl outline-none font-bold border border-stone-100" value={newAppt.room} onChange={e => setNewAppt({...newAppt, room: e.target.value})}>
                     {CLINIC_ROOMS.map(r => <option key={r} value={r}>{r}</option>)}
                 </select>
              </div>
              <button onClick={handleSaveNew} className="w-full bg-stone-800 text-white py-5 rounded-4xl font-black text-lg shadow-2xl shadow-stone-300 hover:bg-stone-900 transition-all hover:scale-[1.02] active:scale-95">確認排入</button>
          </div>
      </Modal>

      {/* Conflict Modal */}
      {conflictData && (
        <Modal isOpen={true} onClose={conflictData.onCancel} title="⚠️ 偵測到排程衝突">
            <div className="space-y-6 text-center">
                <div className="bg-red-50 p-6 rounded-4xl border-2 border-red-100 text-red-700 font-bold flex items-center justify-center">
                   <AlertTriangle className="w-6 h-6 mr-3" />
                   {conflictData.message}
                </div>
                <p className="text-stone-400 font-medium">您是否要忽略衝突並強制排入？</p>
                <div className="flex gap-4">
                    <button onClick={conflictData.onCancel} className="flex-1 py-4 bg-stone-100 rounded-3xl font-bold text-stone-500 hover:bg-stone-200 transition-all">取消</button>
                    <button onClick={conflictData.onForce} className="flex-1 py-4 bg-red-500 text-white rounded-3xl font-bold shadow-lg shadow-red-200 hover:bg-red-600 transition-all">強制排入</button>
                </div>
            </div>
        </Modal>
      )}
    </div>
  );
};
