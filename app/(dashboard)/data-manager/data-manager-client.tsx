"use client";

import { useState, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { updateRowAction, deleteRowAction, addRowAction } from "./actions";

type RowData = {
  id: string; // unique key for react
  sheetRowNumber: number;
  data: string[];
};

import { useTransition } from "react";

function AddRecordModal({ 
  activeTab, 
  headers, 
  onClose, 
  onSuccess 
}: { 
  activeTab: string; 
  headers: string[]; 
  onClose: () => void;
  onSuccess: (newRowData: string[]) => void;
}) {
  const [formData, setFormData] = useState<string[]>(Array(headers.length).fill(""));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSave = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await addRowAction(activeTab, formData);
      if (res.success) {
        onSuccess(formData);  
      } else {
        setErrorMsg(res.error || "Failed to add record");
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
      <div className="glass-panel noise-overlay mesh-ghost flex max-h-[90vh] w-full max-w-2xl animate-pop flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.06] bg-white/[0.02] p-4">
          <h2 className="text-lg font-semibold text-zinc-100">Add New Record to {activeTab}</h2>
          <button onClick={onClose} disabled={isPending} className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-white">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {errorMsg && (
            <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-300 animate-pop">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {headers.map((header, idx) => (
              <div key={idx} className="space-y-1">
                <label className="text-xs font-medium text-zinc-400">{header}</label>
                <input
                  type="text"
                  value={formData[idx]}
                  onChange={e => {
                    const newForm = [...formData];
                    newForm[idx] = e.target.value;
                    setFormData(newForm);
                  }}
                  disabled={isPending}
                  className="field-dark focus:field-dark-focus py-2"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-white/[0.06] bg-white/[0.02] p-4">
          <button
            onClick={onClose}
            disabled={isPending}
            className="btn-ghost-dark h-9 px-4"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={isPending}
            className="btn-blood h-9 px-6"
          >
            {isPending && (
              <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
            )}
            Save Record
          </button>
        </div>
      </div>
    </div>
  );
}

export function DataManagerClient({ 
  tabs, 
  selectedTab, 
  sheetId, 
  initialRows 
}: { 
  tabs: { title: string, sheetId: number }[], 
  selectedTab: string, 
  sheetId: number, 
  initialRows: string[][] 
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Calculate max columns
  const maxCols = useMemo(() => {
    let max = 0;
    initialRows.forEach(r => { if (r.length > max) max = r.length; });
    return Math.max(max, 1);
  }, [initialRows]);

  const [rows, setRows] = useState<RowData[]>(() => 
    initialRows.map((r, i) => ({
      id: `row-${i}-${Date.now()}`,
      sheetRowNumber: i + 1, // Array index 0 -> Row 1
      data: Array.from({ length: maxCols }, (_, colIdx) => r[colIdx] || "")
    }))
  );

  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editBuffer, setEditBuffer] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleTabChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", e.target.value);
    router.push(`?${params.toString()}`);
  };

  const startEdit = (row: RowData) => {
    setEditingRowId(row.id);
    setEditBuffer([...row.data]);
    setErrorMsg(null);
  };

  const cancelEdit = () => {
    setEditingRowId(null);
    setEditBuffer([]);
  };

  const saveEdit = async (row: RowData) => {
    setIsProcessing(true);
    setErrorMsg(null);
    const res = await updateRowAction(selectedTab, row.sheetRowNumber, editBuffer);
    if (res.success) {
      setRows(prev => prev.map(r => r.id === row.id ? { ...r, data: editBuffer } : r));
      setEditingRowId(null);
    } else {
      setErrorMsg(res.error || "Failed to update row");
    }
    setIsProcessing(false);
  };

  const deleteRow = async (row: RowData, arrayIndex: number) => {
    if (!confirm("Are you sure you want to delete this row permanently?")) return;
    setIsProcessing(true);
    setErrorMsg(null);
    
    // Google Sheets API deleteDimension is 0-indexed for startIndex.
    // E.g., sheet row 1 is index 0. So startIndex = sheetRowNumber - 1.
    const res = await deleteRowAction(selectedTab, sheetId, row.sheetRowNumber - 1);
    
    if (res.success) {
      // Re-map all sheetRowNumbers for the rows AFTER this one, 
      // because they literally shift up in the actual Google Sheet.
      setRows(prev => {
        const newRows = [...prev];
        newRows.splice(arrayIndex, 1);
        for (let i = arrayIndex; i < newRows.length; i++) {
          newRows[i] = { ...newRows[i], sheetRowNumber: newRows[i].sheetRowNumber - 1 };
        }
        return newRows;
      });
    } else {
      setErrorMsg(res.error || "Failed to delete row");
    }
    setIsProcessing(false);
  };

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  return (
    <div className="space-y-6 text-sm">
      {isAddModalOpen && (
        <AddRecordModal 
          activeTab={selectedTab} 
          headers={rows[0]?.data || Array.from({ length: maxCols }, (_, i) => `Col ${String.fromCharCode(65 + i)}`)}
          onClose={() => setIsAddModalOpen(false)}
          onSuccess={(newRowData) => {
            setRows(prev => {
              const newSheetRowNumber = prev.length > 0 ? prev[prev.length - 1].sheetRowNumber + 1 : 1;
              return [
                ...prev, 
                { id: `new-${Date.now()}`, sheetRowNumber: newSheetRowNumber, data: newRowData }
              ];
            });
            setIsAddModalOpen(false);
          }}
        />
      )}

      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise flex items-center justify-between gap-4 p-3">
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Target Sheet Tab</label>
          <select
            value={searchParams.get("tab") || tabs[0]?.title || ""}
            onChange={handleTabChange}
            className="field-dark focus:field-dark-focus w-auto py-1.5"
          >
            {tabs.map(t => <option key={t.sheetId} value={t.title}>{t.title}</option>)}
          </select>
        </div>
        <button
          onClick={() => setIsAddModalOpen(true)}
          className="btn-blood h-9 px-4"
        >
          + Add New Record
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-4 text-sm text-rose-300 animate-pop">
          {errorMsg}
        </div>
      )}

      <div className="glass-panel animate-rise overflow-hidden" style={{ animationDelay: "60ms" }}>
        <div className="relative max-h-[70vh] overflow-y-auto">
          <table className="table-shell whitespace-nowrap text-left">
            <thead className="sticky top-0 z-10 border-b border-white/[0.06] bg-black/40 text-xs uppercase text-zinc-500 shadow-sm backdrop-blur-xl">
              <tr>
                <th className="w-16 bg-black/40 px-4 py-3 text-center font-semibold">Row</th>
                {Array.from({ length: maxCols }).map((_, i) => {
                  const headerText = rows[0]?.data[i];
                  const fallbackLabel = `Col ${String.fromCharCode(65 + i)}`;
                  return (
                    <th key={i} className="bg-black/40 px-4 py-3 font-semibold">
                      {headerText || fallbackLabel}
                    </th>
                  );
                })}
                <th className="sticky right-0 z-30 bg-[#131318] px-4 py-3 text-right font-semibold shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.5)]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(1).map((row, index) => {
                const isEditing = editingRowId === row.id;
                return (
                  <tr key={row.id} className={`row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 ${isEditing ? "bg-rose-950/20" : "hover:bg-white/[0.03]"}`}>
                    <td className="px-4 py-3 text-center font-mono text-zinc-600">{row.sheetRowNumber}</td>

                    {Array.from({ length: maxCols }).map((_, colIdx) => (
                      <td key={colIdx} className="px-4 py-3 text-zinc-300">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editBuffer[colIdx] || ""}
                            onChange={e => {
                              const newBuf = [...editBuffer];
                              newBuf[colIdx] = e.target.value;
                              setEditBuffer(newBuf);
                            }}
                            className="w-full min-w-[120px] rounded-lg border border-rose-500/40 bg-black/60 px-2 py-1 text-sm text-zinc-100 outline-none transition-colors placeholder:text-zinc-700 focus:border-rose-500/70"
                          />
                        ) : (
                          <div className="truncate max-w-[200px]" title={row.data[colIdx]}>
                            {row.data[colIdx]}
                          </div>
                        )}
                      </td>
                    ))}

                    <td className="sticky right-0 bg-[#131318] px-4 py-3 text-right shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.3)]">
                      <div className="flex items-center justify-end gap-2">
                        {isEditing ? (
                          <>
                            <button onClick={() => saveEdit(row)} disabled={isProcessing} className="rounded-md px-2 py-0.5 text-[13px] font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/15 disabled:opacity-50">Save</button>
                            <button onClick={cancelEdit} disabled={isProcessing} className="rounded-md px-2 py-0.5 text-[13px] font-medium text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-200 disabled:opacity-50">Cancel</button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => startEdit(row)} disabled={isProcessing || editingRowId !== null} className="rounded-md px-2 py-0.5 text-[13px] font-semibold text-sky-400 transition-colors hover:bg-sky-500/15 disabled:opacity-50">Edit</button>
                            <button onClick={() => deleteRow(row, index)} disabled={isProcessing || editingRowId !== null} className="rounded-md px-2 py-0.5 font-medium text-rose-400 transition-colors hover:bg-rose-500/15 disabled:opacity-50" title="Delete Row">
                              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 inline" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={maxCols + 2} className="px-4 py-8 text-center text-zinc-500">
                    No records found in this sheet tab.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
