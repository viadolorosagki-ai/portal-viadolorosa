import React, { useState } from 'react';
import { Plus, Trash2, Upload, Users } from 'lucide-react';
import { MajelisMember } from '../types';
import { MajelisPhoto } from './ChurchVisuals';

interface AdminMajelisPanelProps {
  majelis: MajelisMember[];
  onChangeMajelis: (next: MajelisMember[]) => void;
  onNotify: (msg: string) => void;
}

async function compressPhotoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 420;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(typeof reader.result === 'string' ? reader.result : '');
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => reject(new Error('Gagal membaca gambar'));
      img.src = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.onerror = () => reject(new Error('Gagal membaca file'));
    reader.readAsDataURL(file);
  });
}

export const AdminMajelisPanel: React.FC<AdminMajelisPanelProps> = ({
  majelis,
  onChangeMajelis,
  onNotify,
}) => {
  const [newName, setNewName] = useState('');
  const [newPosition, setNewPosition] = useState('');
  const [newPhotoUrl, setNewPhotoUrl] = useState('');

  const handleUpdateField = (
    id: string,
    field: keyof Omit<MajelisMember, 'id'>,
    value: string
  ) => {
    onChangeMajelis(
      majelis.map((m) => (m.id === id ? { ...m, [field]: value } : m))
    );
  };

  const handleUploadPhoto = async (id: string, file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await compressPhotoToDataUrl(file);
      handleUpdateField(id, 'photoUrl', dataUrl);
      onNotify('Foto majelis berhasil dipasang.');
    } catch {
      onNotify('Gagal memproses file foto. Gunakan JPG/PNG.');
    }
  };

  const handleUploadNewPhoto = async (file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await compressPhotoToDataUrl(file);
      setNewPhotoUrl(dataUrl);
    } catch {
      onNotify('Gagal memproses file foto.');
    }
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPosition.trim()) return;
    const item: MajelisMember = {
      id: `m-${Date.now()}`,
      name: newName.trim(),
      position: newPosition.trim(),
      photoUrl: newPhotoUrl.trim() || undefined,
    };
    onChangeMajelis([...majelis, item]);
    setNewName('');
    setNewPosition('');
    setNewPhotoUrl('');
    onNotify(`Anggota Majelis "${item.name}" ditambahkan.`);
  };

  const handleDelete = (id: string) => {
    onChangeMajelis(majelis.filter((m) => m.id !== id));
    onNotify('Anggota Majelis dihapus dari daftar.');
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-[#C2410C] dark:text-[#E5A93C]" />
          <div>
            <h2 className="font-display text-lg font-bold text-[#C2410C] dark:text-white">
              Struktur & Foto Majelis Jemaat
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Unggah foto langsung dari HP/laptop atau tempel tautan foto Google Drive untuk masing-masing pelayan majelis. Perubahan langsung tampil di menu <strong>Profil & Kontak</strong>.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {majelis.map((m) => (
            <div
              key={m.id}
              className="rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center gap-4"
            >
              <MajelisPhoto photoUrl={m.photoUrl} name={m.name} size="md" />

              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
                <input
                  type="text"
                  value={m.name}
                  onChange={(e) => handleUpdateField(m.id, 'name', e.target.value)}
                  placeholder="Nama Lengkap & Gelar"
                  className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold"
                />
                <input
                  type="text"
                  value={m.position}
                  onChange={(e) => handleUpdateField(m.id, 'position', e.target.value)}
                  placeholder="Jabatan Majelis"
                  className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
                />
                <input
                  type="text"
                  value={m.photoUrl && m.photoUrl.startsWith('data:') ? '' : m.photoUrl || ''}
                  onChange={(e) => handleUpdateField(m.id, 'photoUrl', e.target.value)}
                  placeholder={
                    m.photoUrl?.startsWith('data:')
                      ? 'Foto sudah terunggah (pilih file baru untuk mengganti)'
                      : 'Tautan URL / Google Drive foto (opsional)'
                  }
                  className="sm:col-span-2 min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>

              <div className="flex sm:flex-col items-center gap-2 shrink-0">
                <label className="min-h-[36px] px-3 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] dark:bg-[#D4AF37] dark:text-[#0B1120] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah Foto</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      handleUploadPhoto(m.id, e.target.files?.[0] || null);
                      e.target.value = '';
                    }}
                  />
                </label>
                <div className="flex items-center gap-1">
                  {m.photoUrl && (
                    <button
                      type="button"
                      onClick={() => handleUpdateField(m.id, 'photoUrl', '')}
                      className="min-h-[32px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Hapus Foto
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Hapus ${m.name}`}
                    onClick={() => handleDelete(m.id)}
                    className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add new Majelis member */}
      <form
        onSubmit={handleAddMember}
        className="rounded-2xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
      >
        <h3 className="font-display text-base font-bold text-[#C2410C] dark:text-white flex items-center gap-2">
          <Plus className="w-4 h-4" />
          <span>Tambah Anggota Majelis Jemaat</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nama Lengkap & Gelar *"
            className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
          />
          <input
            type="text"
            required
            value={newPosition}
            onChange={(e) => setNewPosition(e.target.value)}
            placeholder="Jabatan *"
            className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-sm"
          />
          <input
            type="text"
            value={newPhotoUrl.startsWith('data:') ? '' : newPhotoUrl}
            onChange={(e) => setNewPhotoUrl(e.target.value)}
            placeholder={
              newPhotoUrl.startsWith('data:')
                ? 'Foto baru siap disimpan'
                : 'URL / Google Drive Foto (opsional)'
            }
            className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-xs"
          />
          <div className="flex items-center gap-2">
            <label className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#E5A93C]" />
              <span>Pilih Foto</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  handleUploadNewPhoto(e.target.files?.[0] || null);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="submit"
              className="flex-1 min-h-[42px] px-4 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold cursor-pointer"
            >
              Simpan Anggota
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
