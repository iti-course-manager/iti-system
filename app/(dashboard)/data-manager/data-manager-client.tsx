"use client";

import { useState, useMemo, useEffect } from "react";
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
  onSuccess: (newRowData: string[], newSheetRowNumber: number) => void;
}) {
  const [formData, setFormData] = useState<string[]>(Array(headers.length).fill(""));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSave = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await addRowAction(activeTab, formData);
      if (res.success) {
        // We do not have the exact new sheetRowNumber easily without fetching, 
        // but it will be appended to the end. The parent will handle assigning the ID.
        // We'll just pass a placeholder 9999 or let parent calculate it from rows.length.
        // Actually, the server action append might not return the row index.
        // Let's just pass the row data and the parent will calculate length + 1.
        onSuccess(formData, 9999); 
      } else {
        setErrorMsg(res.error || "Failed to add record");
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-[#0f172a] rounded-xl border border-slate-800 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-900/50">
          <h2 className="text-lg font-semibold text-white">Add New Record to {activeTab}</h2>
          <button onClick={onClose} disabled={isPending} className="text-slate-400 hover:text-white transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
        
        <div className="p-4 overflow-y-auto flex-1 space-y-4">
          {errorMsg && (
            <div className="p-3 bg-red-900/50 border border-red-800 text-red-200 rounded-md text-sm">
              {errorMsg}
            </div>
          )}
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {headers.map((header, idx) => (
              <div key={idx} className="space-y-1">
                <label className="text-xs font-medium text-slate-400">{header}</label>
                <input
                  type="text"
                  value={formData[idx]}
                  onChange={e => {
                    const newForm = [...formData];
                    newForm[idx] = e.target.value;
                    setFormData(newForm);
                  }}
                  disabled={isPending}
                  className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded px-3 py-2 focus:ring-1 focus:ring-accent outline-none text-sm"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="p-4 border-t border-slate-800 bg-slate-900/50 flex justify-end gap-3">
          <button 
            onClick={onClose} 
            disabled={isPending}
            className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white transition-colors"
          >
            Cancel
          </button>
          <button 
            onClick={handleSave}
            disabled={isPending}
            className="bg-accent text-white px-6 py-2 rounded-md text-sm font-medium hover:bg-red-800 transition-colors disabled:opacity-50 flex items-center gap-2"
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

  useEffect(() => {
    setRows(
      initialRows.map((r, i) => ({
        id: `row-${i}-${Date.now()}`,
        sheetRowNumber: i + 1,
        data: Array.from({ length: maxCols }, (_, colIdx) => r[colIdx] || "")
      }))
    );
  }, [initialRows, maxCols]);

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
    const res = await deleteRowAction(sheetId, row.sheetRowNumber - 1);
    
    if (res.success) {
      // Re-map all sheetRowNumbers for the rows AFTER this one, 
      // because they literally shift up in the actual Google Sheet.
      setRows(prev => {
        const newRows = [...prev];
        newRows.splice(arrayIndex, 1);
        for (let i = arrayIndex; i < newRows.length; i++) {
          newRows[i].sheetRowNumber -= 1;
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
          onSuccess={(newRowData, newSheetRowNumber) => {
            setRows(prev => [
              ...prev, 
              { id: `new-${Date.now()}`, sheetRowNumber: newSheetRowNumber, data: newRowData }
            ]);
            setIsAddModalOpen(false);
          }}
        />
      )}

      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 bg-slate-800/50 p-3 rounded-lg border border-slate-700/50">
          <label className="font-medium text-slate-300">Target Sheet Tab:</label>
          <select
            value={searchParams.get("tab") || tabs[0]?.title || ""}
            onChange={handleTabChange}
            className="bg-slate-950 border border-slate-700 text-slate-100 rounded-md py-1.5 px-3 focus:ring-2 focus:ring-accent"
          >
            {tabs.map(t => <option key={t.sheetId} value={t.title}>{t.title}</option>)}
          </select>
        </div>
        <button
          onClick={() => setIsAddModalOpen(true)}
          className="bg-accent text-white px-4 py-2 rounded-md font-medium hover:bg-red-800 transition-colors"
        >
          + Add New Record
        </button>
      </div>

      {errorMsg && (
        <div className="p-4 bg-red-900/50 border border-red-800 text-red-200 rounded-md">
          {errorMsg}
        </div>
      )}

      <div className="bg-slate-900 rounded-xl shadow-sm">
        <div className="overflow-y-auto max-h-[70vh] relative border border-slate-800 rounded-md">
          <table className="w-full text-left text-slate-300 whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-slate-900 border-b border-slate-700 text-xs text-slate-400 uppercase shadow-sm">
              <tr>
                <th className="px-4 py-3 font-medium w-16 text-center">Row</th>
                {Array.from({ length: maxCols }).map((_, i) => {
                  const headerText = rows[0]?.data[i];
                  const fallbackLabel = `Col ${String.fromCharCode(65 + i)}`;
                  return (
                    <th key={i} className="px-4 py-3 font-medium">
                      {headerText || fallbackLabel}
                    </th>
                  );
                })}
                <th className="px-4 py-3 font-medium text-right sticky right-0 z-30 bg-slate-900 shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.5)]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(1).map((row, index) => {
                const isEditing = editingRowId === row.id;
                return (
                  <tr key={row.id} className="border-b border-slate-800 last:border-0 hover:bg-slate-800/50 transition-colors">
                    <td className="px-4 py-3 text-center text-slate-500 font-mono">{row.sheetRowNumber}</td>
                    
                    {Array.from({ length: maxCols }).map((_, colIdx) => (
                      <td key={colIdx} className="px-4 py-3">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editBuffer[colIdx] || ""}
                            onChange={e => {
                              const newBuf = [...editBuffer];
                              newBuf[colIdx] = e.target.value;
                              setEditBuffer(newBuf);
                            }}
                            className="w-full min-w-[120px] bg-slate-950 border border-slate-700 text-slate-100 rounded px-2 py-1 focus:ring-1 focus:ring-accent"
                          />
                        ) : (
                          <div className="truncate max-w-[200px]" title={row.data[colIdx]}>
                            {row.data[colIdx]}
                          </div>
                        )}
                      </td>
                    ))}

                    <td className="px-4 py-3 text-right sticky right-0 bg-slate-900 shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.3)]">
                      <div className="flex items-center justify-end gap-2">
                        {isEditing ? (
                          <>
                            <button onClick={() => saveEdit(row)} disabled={isProcessing} className="text-green-500 hover:text-green-400 font-medium px-2 disabled:opacity-50">Save</button>
                            <button onClick={cancelEdit} disabled={isProcessing} className="text-slate-400 hover:text-slate-300 font-medium px-2 disabled:opacity-50">Cancel</button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => startEdit(row)} disabled={isProcessing || editingRowId !== null} className="text-blue-400 hover:text-blue-300 font-medium px-2 disabled:opacity-50">Edit</button>
                            <button onClick={() => deleteRow(row, index)} disabled={isProcessing || editingRowId !== null} className="text-red-500 hover:text-red-400 font-medium px-2 disabled:opacity-50" title="Delete Row">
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
                  <td colSpan={maxCols + 2} className="px-4 py-8 text-center text-slate-500">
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
