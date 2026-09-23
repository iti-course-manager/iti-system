"use client";

import { useState } from "react";
import { cleanWithAI, applyCleanMappingAction } from "./actions";

export function CleanerClient({ 
  rawData 
}: { 
  rawData: { universities: string[], faculties: string[] } 
}) {
  const [activeTab, setActiveTab] = useState<"University" | "Faculty">("University");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [mapping, setMapping] = useState<Record<string, string> | null>(null);
  
  // Track which original strings the user wants to apply changes to
  const [approvedKeys, setApprovedKeys] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ text: string, type: "success" | "error" } | null>(null);

  const activeData = activeTab === "University" ? rawData.universities : rawData.faculties;

  const handleClean = async () => {
    setIsProcessing(true);
    setMapping(null);
    setMessage(null);
    setApprovedKeys(new Set());
    
    try {
      const result = await cleanWithAI(activeData);
      
      if (!result.success || !result.data) {
        setMessage({ text: result.error || "Unknown AI error", type: "error" });
        return;
      }
      
      setMapping(result.data);
      
      // By default, approve all mappings where the proposed value is different from the original
      const defaultApproved = new Set<string>();
      Object.entries(result.data).forEach(([original, proposed]) => {
        if (original !== proposed) {
          defaultApproved.add(original);
        }
      });
      setApprovedKeys(defaultApproved);
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : "Failed to process with AI";
      setMessage({ text: errorMsg, type: "error" });
    } finally {
      setIsProcessing(false);
    }
  };

  const toggleApproval = (key: string) => {
    setApprovedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleApply = async () => {
    if (!mapping) return;
    
    setIsApplying(true);
    setMessage(null);
    
    try {
      // Build a subset of the mapping that only includes approved keys
      const finalMapping: Record<string, string> = {};
      approvedKeys.forEach(key => {
        finalMapping[key] = mapping[key];
      });
      
      if (Object.keys(finalMapping).length === 0) {
        setMessage({ text: "No changes selected to apply.", type: "error" });
        setIsApplying(false);
        return;
      }
      
      const res = await applyCleanMappingAction(activeTab, finalMapping);
      if (res.success) {
        setMessage({ text: `Successfully updated ${res.updatedCount} cells in the main sheet!`, type: "success" });
        setMapping(null);
        setApprovedKeys(new Set());
      }
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : "Failed to apply changes";
      setMessage({ text: errorMsg, type: "error" });
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex gap-4 border-b border-slate-800 pb-2">
        <button 
          className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${activeTab === "University" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-slate-200"}`}
          onClick={() => { setActiveTab("University"); setMapping(null); setMessage(null); }}
        >
          University ({rawData.universities.length} unique)
        </button>
        <button 
          className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${activeTab === "Faculty" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-slate-200"}`}
          onClick={() => { setActiveTab("Faculty"); setMapping(null); setMessage(null); }}
        >
          Faculty ({rawData.faculties.length} unique)
        </button>
      </div>

      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-400">
          Click below to send all unique <span className="font-semibold text-slate-200">{activeTab}</span> names to Gemini for standardization.
        </p>
        <button
          onClick={handleClean}
          disabled={isProcessing || isApplying || activeData.length === 0}
          className="bg-accent text-white px-5 py-2 rounded-md font-medium hover:bg-red-800 transition-colors disabled:opacity-50"
        >
          {isProcessing ? "Processing with AI..." : `Clean ${activeTab === "Faculty" ? "Faculties" : "Universities"}`}
        </button>
      </div>

      {message && (
        <div className={`p-4 rounded-md border ${message.type === "success" ? "bg-green-900/30 border-green-800 text-green-200" : "bg-red-900/50 border-red-800 text-red-200"}`}>
          {message.text}
        </div>
      )}

      {mapping && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
          <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-950">
            <h3 className="text-sm font-medium text-slate-300">Proposed Standardization</h3>
            <button
              onClick={handleApply}
              disabled={isApplying || approvedKeys.size === 0}
              className="bg-emerald-600 text-white px-4 py-1.5 text-sm rounded-md font-medium hover:bg-emerald-700 transition-colors disabled:opacity-50"
            >
              {isApplying ? "Applying..." : `Apply ${approvedKeys.size} Approved Changes`}
            </button>
          </div>
          
          <div className="max-h-[60vh] overflow-y-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="sticky top-0 z-10 bg-slate-900 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-medium w-12 text-center">Approve</th>
                  <th className="px-4 py-3 font-medium">Original Value</th>
                  <th className="px-4 py-3 font-medium text-emerald-400">Proposed Standardization</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {Object.entries(mapping).map(([original, proposed]) => {
                  const hasChanged = original !== proposed;
                  if (!hasChanged) return null; // Hide identical mappings to save space

                  return (
                    <tr key={original} className="hover:bg-slate-800/50 transition-colors">
                      <td className="px-4 py-3 text-center">
                        <input 
                          type="checkbox" 
                          checked={approvedKeys.has(original)}
                          onChange={() => toggleApproval(original)}
                          className="rounded border-slate-700 bg-slate-800 text-accent focus:ring-accent"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400">{original}</td>
                      <td className="px-4 py-3 font-mono font-medium text-slate-200">{proposed}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
