import { useState, useEffect, useCallback, useRef } from 'react';
import { Plus, Trash2, Play, Square, Clock, CheckCircle2, AlertCircle, Loader2, Copy, RotateCcw, Save, Bookmark, Volume2, VolumeX, Zap } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

const FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLScY4vrnuPwzMJRoBxxYHdNFATWYmRQkbwSLPH0K07YqId1kdA/formResponse";

const LOCATIONS = [
  "Сары-Челек",
  "Алтын-Арашан",
  "Жети-Огуз",
  "Сон-Кол",
  "Кел-Суу",
  "Ала-Кол"
];

const STORAGE_KEY_RESPONSES = "sniper_responses_v2";
const STORAGE_KEY_PRESETS = "sniper_presets_v2";
const STORAGE_KEY_SETTINGS = "sniper_settings_v2";

interface ResponseData {
  id: string;
  "entry.1526966138": string; // Name
  "entry.1418305277": string; // Location
  "entry.1057277592": string; // Day
  status: 'idle' | 'pending' | 'success' | 'error';
}

interface Preset {
  id: string;
  name: string;
  responses: ResponseData[];
}

const playAudioBeep = (type: 'arm' | 'success' | 'error') => {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'arm') {
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.2);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } else if (type === 'success') {
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1);
      osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.35);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } else if (type === 'error') {
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      osc.frequency.setValueAtTime(110, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    }
  } catch (e) {}
};

export default function App() {
  const [responses, setResponses] = useState<ResponseData[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_RESPONSES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return [
      {
        id: crypto.randomUUID(),
        "entry.1526966138": "Айтегин К",
        "entry.1418305277": "Сары-Челек",
        "entry.1057277592": "Суббота",
        status: 'idle'
      }
    ];
  });

  const [targetH, setTargetH] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (saved) return JSON.parse(saved).targetH || "20";
    } catch (e) {}
    return "20";
  });

  const [targetM, setTargetM] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (saved) return JSON.parse(saved).targetM || "0";
    } catch (e) {}
    return "0";
  });

  const [targetS, setTargetS] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (saved) return JSON.parse(saved).targetS || "0";
    } catch (e) {}
    return "0";
  });

  const [leadTime, setLeadTime] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (saved) return JSON.parse(saved).leadTime || "250";
    } catch (e) {}
    return "250";
  });

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date().toLocaleTimeString('en-GB', { hour12: false }));
  const [serverTime, setServerTime] = useState<string | null>(null);
  const [timeSource, setTimeSource] = useState<'local' | 'server'>('local');
  const [timeOffset, setTimeOffset] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);
  const [pingMs, setPingMs] = useState<number | null>(null);

  // Presets state
  const [presets, setPresets] = useState<Preset[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PRESETS);
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });
  const [presetName, setPresetName] = useState("");

  // Countdown display
  const [countdownText, setCountdownText] = useState("");

  // Save responses to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_RESPONSES, JSON.stringify(responses.map(r => ({ ...r, status: 'idle' }))));
    } catch (e) {}
  }, [responses]);

  // Save settings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify({ targetH, targetM, targetS, leadTime }));
    } catch (e) {}
  }, [targetH, targetM, targetS, leadTime]);

  const targetTime = `${targetH.padStart(2, '0')}:${targetM.padStart(2, '0')}:${targetS.padStart(2, '0')}`;

  // Update current time every 100ms for precision
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      const syncedNow = timeSource === 'server' ? now + timeOffset : now;
      const date = new Date(syncedNow);
      setCurrentTime(date.toLocaleTimeString('en-GB', { hour12: false }));
    }, 100);

    const fetchServerTime = async () => {
      try {
        const start = Date.now();
        const res = await fetch("/api/health");
        const data = await res.json();
        const end = Date.now();
        const latency = (end - start) / 2;
        setPingMs(Math.round(end - start));
        
        if (data.serverTimestamp) {
          const offset = (data.serverTimestamp + latency) - end;
          setTimeOffset(offset);
          setServerTime(data.serverTime);
        }
      } catch (e) { /* ignore */ }
    };
    fetchServerTime();
    const serverTimer = setInterval(fetchServerTime, 10000);

    return () => {
      clearInterval(timer);
      clearInterval(serverTimer);
    };
  }, [timeSource, timeOffset]);

  const addLog = (msg: string) => {
    setLogs(prev => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 50));
  };

  const [isArmed, setIsArmed] = useState(false);
  const isProcessing = useRef(false);
  const armTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Live countdown timer when armed
  useEffect(() => {
    if (!isArmed) {
      setCountdownText("");
      return;
    }

    const interval = setInterval(() => {
      const now = Date.now();
      const syncedNow = timeSource === 'server' ? now + timeOffset : now;
      
      const targetDate = new Date(syncedNow);
      targetDate.setHours(Number(targetH), Number(targetM), Number(targetS), 0);
      let targetTimestamp = targetDate.getTime();
      if (targetTimestamp < syncedNow - 1000 * 5) {
        targetTimestamp += 1000 * 60 * 60 * 24;
      }

      const diff = targetTimestamp - syncedNow;
      if (diff <= 0) {
        setCountdownText("00:00:00.000 (TRIGGERED)");
      } else {
        const h = Math.floor(diff / (1000 * 60 * 60)).toString().padStart(2, '0');
        const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)).toString().padStart(2, '0');
        const s = Math.floor((diff % (1000 * 60)) / 1000).toString().padStart(2, '0');
        const ms = (diff % 1000).toString().padStart(3, '0');
        setCountdownText(`${h}:${m}:${s}.${ms}`);
      }
    }, 40);

    return () => clearInterval(interval);
  }, [isArmed, targetH, targetM, targetS, timeSource, timeOffset]);

  const executeSniper = async () => {
    if (isProcessing.current) return;
    isProcessing.current = true;
    
    // Calculate target timestamp based on the displayed clock
    const now = Date.now();
    const syncedNow = timeSource === 'server' ? now + timeOffset : now;
    
    const targetDate = new Date(syncedNow);
    targetDate.setHours(Number(targetH), Number(targetM), Number(targetS), 0);
    
    let targetTimestamp = targetDate.getTime();
    
    // If target is in the past, assume it's for tomorrow
    if (targetTimestamp < syncedNow - 1000 * 10) {
      targetTimestamp += 1000 * 60 * 60 * 24;
    }

    // Convert target timestamp to absolute server time
    const finalServerTimestamp = timeSource === 'local' ? targetTimestamp + timeOffset : targetTimestamp;

    try {
      addLog(`[System] TRIGGERED! Sending payload to server (Target: ${new Date(finalServerTimestamp).toISOString()}, Lead: ${leadTime}ms)`);
      const response = await fetch("/api/arm-sniper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetTimestamp: finalServerTimestamp,
          leadTime: Number(leadTime),
          responses: responses.map(r => ({
            id: r.id,
            data: {
              "entry.1526966138": r["entry.1526966138"],
              "entry.1418305277": r["entry.1418305277"],
              "entry.1057277592": r["entry.1057277592"],
            }
          }))
        })
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Server returned ${response.status}: ${text.slice(0, 100)}`);
      }

      const result = await response.json();
      
      let anySuccess = false;
      // Update statuses based on server results
      setResponses(current => current.map(r => {
        const res = result.results?.find((res: any) => res.id === r.id);
        if (res?.success) anySuccess = true;
        return res ? { ...r, status: res.success ? 'success' : 'error' } : r;
      }));

      if (soundEnabled) {
        playAudioBeep(anySuccess ? 'success' : 'error');
      }
      
      result.results?.forEach((res: any, i: number) => {
        if (res.success) {
          addLog(`Response ${i + 1} sent successfully.`);
        } else {
          addLog(`Response ${i + 1} failed: ${res.error}`);
        }
      });
    } catch (error) {
      if (soundEnabled) playAudioBeep('error');
      addLog(`Critical Error: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsRunning(false);
      setIsArmed(false);
      isProcessing.current = false;
      addLog("Sniper session concluded.");
    }
  };

  const armSniper = () => {
    if (isArmed) {
      setIsArmed(false);
      setIsRunning(false);
      if (armTimerRef.current) clearInterval(armTimerRef.current);
      addLog("Sniper DISARMED.");
      return;
    }

    if (soundEnabled) playAudioBeep('arm');

    // Reset statuses
    setResponses(current => current.map(r => ({ ...r, status: 'idle' })));

    // Calculate target timestamp based on displayed clock
    const now = Date.now();
    const syncedNow = timeSource === 'server' ? now + timeOffset : now;
    
    const targetDate = new Date(syncedNow);
    targetDate.setHours(Number(targetH), Number(targetM), Number(targetS), 0);
    
    let targetTimestamp = targetDate.getTime();
    if (targetTimestamp < syncedNow - 1000 * 5) {
      targetTimestamp += 1000 * 60 * 60 * 24;
    }

    const displayTarget = new Date(targetTimestamp);
    const targetStr = displayTarget.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    
    setIsArmed(true);
    setIsRunning(true);
    addLog(`System ARMED (${timeSource.toUpperCase()}). Waiting for trigger. Target: ${targetStr}`);

    // Client-side wait loop
    armTimerRef.current = setInterval(() => {
      const currentNow = Date.now();
      const currentSyncedNow = timeSource === 'server' ? currentNow + timeOffset : currentNow;
      const diff = targetTimestamp - currentSyncedNow;

      // Trigger 2s before target to ensure server has time to prepare
      if (diff <= 2000) { 
        if (armTimerRef.current) clearInterval(armTimerRef.current);
        executeSniper();
      }
    }, 20);
  };

  useEffect(() => {
    return () => {
      if (armTimerRef.current) clearInterval(armTimerRef.current);
    };
  }, []);

  const addMinutesToTarget = (mins: number) => {
    const now = new Date();
    now.setMinutes(now.getMinutes() + mins);
    setTargetH(now.getHours().toString().padStart(2, '0'));
    setTargetM(now.getMinutes().toString().padStart(2, '0'));
    setTargetS("00");
    addLog(`Target time set to +${mins}m (${now.toLocaleTimeString('en-GB')}).`);
  };

  const setNextTopOfHour = () => {
    const now = new Date();
    now.setHours(now.getHours() + 1, 0, 0, 0);
    setTargetH(now.getHours().toString().padStart(2, '0'));
    setTargetM("00");
    setTargetS("00");
    addLog(`Target time set to next top of hour (${now.toLocaleTimeString('en-GB')}).`);
  };

  const testSend = async () => {
    if (isProcessing.current) return;
    
    isProcessing.current = true;
    addLog("Initiating IMMEDIATE test send...");
    
    try {
      const now = new Date();
      const response = await fetch("/api/arm-sniper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetTimestamp: now.getTime(),
          responses: responses.map(r => ({
            id: r.id,
            data: {
              "entry.1526966138": r["entry.1526966138"],
              "entry.1418305277": r["entry.1418305277"],
              "entry.1057277592": r["entry.1057277592"],
            }
          }))
        })
      });

      const result = await response.json();
      if (response.ok) {
        if (soundEnabled) playAudioBeep('success');
        addLog(`Test send completed. Results: ${JSON.stringify(result.results.map((r: any) => r.status))}`);
      } else {
        if (soundEnabled) playAudioBeep('error');
        addLog(`Test send failed: ${result.error}`);
      }
    } catch (error) {
      if (soundEnabled) playAudioBeep('error');
      addLog(`Test send error: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      isProcessing.current = false;
    }
  };

  const testConnection = async () => {
    addLog("Testing connection to proxy server...");
    const start = Date.now();
    try {
      const res = await fetch("/api/health");
      const elapsed = Date.now() - start;
      setPingMs(elapsed);

      if (!res.ok) {
        const text = await res.text();
        addLog(`Connection test: FAILED (Status ${res.status}: ${text.slice(0, 50)}...)`);
        return;
      }
      const data = await res.json();
      if (data.status === "ok") {
        addLog(`Connection test: SUCCESS (Ping: ${elapsed}ms)`);
      } else {
        addLog("Connection test: FAILED (Unexpected JSON structure)");
      }
    } catch (e) {
      addLog(`Connection test: ERROR (${e instanceof Error ? e.message : 'Unknown error'})`);
    }
  };

  const autoSetLeadTime = () => {
    const ping = pingMs || 150;
    const recommended = Math.max(100, Math.round(ping + 100));
    setLeadTime(recommended.toString());
    addLog(`Lead time set to ${recommended}ms based on latency (${ping}ms + 100ms buffer).`);
  };

  const addRow = () => {
    setResponses([...responses, {
      id: crypto.randomUUID(),
      "entry.1526966138": "",
      "entry.1418305277": LOCATIONS[0],
      "entry.1057277592": "",
      status: 'idle'
    }]);
  };

  const duplicateRow = (id: string) => {
    const targetRow = responses.find(r => r.id === id);
    if (!targetRow) return;
    const newRow: ResponseData = {
      ...targetRow,
      id: crypto.randomUUID(),
      status: 'idle'
    };
    const index = responses.findIndex(r => r.id === id);
    const updated = [...responses];
    updated.splice(index + 1, 0, newRow);
    setResponses(updated);
    addLog("Duplicated response row.");
  };

  const removeRow = (id: string) => {
    if (responses.length <= 1) {
      addLog("Cannot delete the last row.");
      return;
    }
    setResponses(responses.filter(r => r.id !== id));
  };

  const updateRow = (id: string, field: keyof ResponseData, value: string) => {
    setResponses(responses.map(r => r.id === id ? { ...r, [field]: value } : r));
  };

  const resetStatuses = () => {
    setResponses(responses.map(r => ({ ...r, status: 'idle' })));
    addLog("Reset all row statuses to idle.");
  };

  const clearLogs = () => {
    setLogs([]);
  };

  // Preset functions
  const savePreset = () => {
    if (!presetName.trim()) return;
    const newPreset: Preset = {
      id: crypto.randomUUID(),
      name: presetName.trim(),
      responses: responses.map(r => ({ ...r, status: 'idle' }))
    };
    const updated = [...presets, newPreset];
    setPresets(updated);
    try {
      localStorage.setItem(STORAGE_KEY_PRESETS, JSON.stringify(updated));
    } catch (e) {}
    setPresetName("");
    addLog(`Preset "${newPreset.name}" saved.`);
  };

  const loadPreset = (preset: Preset) => {
    setResponses(preset.responses.map(r => ({ ...r, id: crypto.randomUUID(), status: 'idle' })));
    addLog(`Loaded preset "${preset.name}".`);
  };

  const deletePreset = (id: string) => {
    const updated = presets.filter(p => p.id !== id);
    setPresets(updated);
    try {
      localStorage.setItem(STORAGE_KEY_PRESETS, JSON.stringify(updated));
    } catch (e) {}
  };

  return (
    <div className="min-h-screen p-3 md:p-8 max-w-6xl mx-auto">
      <header className="mb-8 md:mb-12 border-b border-black pb-4 flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl md:text-4xl font-serif italic tracking-tight">Form Sniper v1.0</h1>
            <button 
              onClick={() => setSoundEnabled(!soundEnabled)}
              title={soundEnabled ? "Mute audio notification" : "Enable audio notification"}
              className={`p-1.5 border border-black text-xs flex items-center gap-1 ${soundEnabled ? 'bg-black text-white' : 'opacity-40 hover:opacity-100'}`}
            >
              {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            </button>
          </div>
          <p className="text-[10px] md:text-xs uppercase tracking-widest opacity-60 mt-1 md:mt-2">Automated Google Form Submission Engine</p>
        </div>
        <div className="w-full md:w-auto flex justify-between md:justify-end gap-4 md:gap-6 border-t md:border-t-0 border-black/5 pt-4 md:pt-0">
          <div>
            <div className="text-2xl md:text-3xl font-mono tracking-tighter text-blue-600">{currentTime}</div>
            <div className="text-[9px] md:text-[10px] uppercase opacity-50 font-mono">
              {timeSource === 'local' ? 'Ваше время (Local)' : 'Синхронизировано (Server)'}
            </div>
          </div>
          {timeSource === 'local' && serverTime && (
            <div>
              <div className="text-2xl md:text-3xl font-mono tracking-tighter opacity-40">{serverTime}</div>
              <div className="text-[9px] md:text-[10px] uppercase opacity-50 font-mono">Время сервера (UTC+06:00)</div>
            </div>
          )}
        </div>
      </header>

      <main className="grid grid-cols-1 lg:grid-cols-3 gap-6 md:gap-8">
        {/* Configuration Panel */}
        <div className="lg:col-span-2 space-y-6 order-2 lg:order-1">
          <section className="bg-white/50 p-4 md:p-6 border border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
              <h2 className="font-serif italic text-xl">Response Queue</h2>
              <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                <button onClick={testSend} className="btn-brutal flex-1 sm:flex-none text-xs py-2 px-3 flex items-center justify-center gap-2 opacity-60 hover:opacity-100 text-blue-600">
                  Test Send
                </button>
                <button onClick={testConnection} className="btn-brutal flex-1 sm:flex-none text-xs py-2 px-3 flex items-center justify-center gap-2 opacity-60 hover:opacity-100">
                  Test Link
                </button>
                <button onClick={resetStatuses} title="Reset status icons" className="btn-brutal flex-1 sm:flex-none text-xs py-2 px-3 flex items-center justify-center gap-1 opacity-60 hover:opacity-100">
                  <RotateCcw size={12} /> Reset
                </button>
                <button onClick={addRow} className="btn-brutal flex-1 sm:flex-none text-xs py-2 px-3 flex items-center justify-center gap-2 bg-black text-white">
                  <Plus size={14} /> Add Row
                </button>
              </div>
            </div>

            <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead>
                  <tr className="data-row header">
                    <th className="col-header py-2 px-2 md:px-4 w-8 md:w-12">#</th>
                    <th className="col-header py-2 px-2 md:px-4">Name (1526966138)</th>
                    <th className="col-header py-2 px-2 md:px-4">Location (1418305277)</th>
                    <th className="col-header py-2 px-2 md:px-4">Day (1057277592)</th>
                    <th className="col-header py-2 px-2 md:px-4 w-16 text-center">Status</th>
                    <th className="col-header py-2 px-2 md:px-4 w-16 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  <AnimatePresence mode="popLayout">
                    {responses.map((resp, index) => (
                      <motion.tr 
                        key={resp.id}
                        layout
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                        className="data-row"
                      >
                        <td className="py-3 px-2 md:px-4 data-value text-[10px] md:text-xs opacity-40">{index + 1}</td>
                        <td className="py-2 md:py-3 px-2 md:px-4">
                          <input 
                            value={resp["entry.1526966138"]}
                            onChange={(e) => updateRow(resp.id, "entry.1526966138", e.target.value)}
                            className="input-brutal w-full text-sm"
                            placeholder="e.g. John Doe"
                          />
                        </td>
                        <td className="py-2 md:py-3 px-2 md:px-4">
                          <select 
                            value={resp["entry.1418305277"]}
                            onChange={(e) => updateRow(resp.id, "entry.1418305277", e.target.value)}
                            className="input-brutal w-full text-sm bg-transparent cursor-pointer"
                          >
                            {LOCATIONS.map((loc) => (
                              <option key={loc} value={loc} className="bg-[var(--bg)] text-[var(--ink)]">
                                {loc}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 md:py-3 px-2 md:px-4">
                          <input 
                            value={resp["entry.1057277592"]}
                            onChange={(e) => updateRow(resp.id, "entry.1057277592", e.target.value)}
                            className="input-brutal w-full text-sm"
                            placeholder="e.g. Monday"
                          />
                        </td>
                        <td className="py-3 px-2 md:px-4 text-center">
                          {resp.status === 'pending' && <Loader2 size={16} className="animate-spin mx-auto opacity-50" />}
                          {resp.status === 'success' && <CheckCircle2 size={16} className="text-green-600 mx-auto" />}
                          {resp.status === 'error' && <AlertCircle size={16} className="text-red-600 mx-auto" />}
                          {resp.status === 'idle' && <div className="w-2 h-2 rounded-full bg-black/10 mx-auto" />}
                        </td>
                        <td className="py-3 px-2 md:px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button 
                              onClick={() => duplicateRow(resp.id)}
                              title="Duplicate row"
                              className="opacity-30 hover:opacity-100 hover:text-blue-600 transition-opacity p-1"
                            >
                              <Copy size={13} />
                            </button>
                            <button 
                              onClick={() => removeRow(resp.id)}
                              title="Delete row"
                              className="opacity-30 hover:opacity-100 hover:text-red-600 transition-opacity p-1"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </motion.tr>
                    ))}
                  </AnimatePresence>
                </tbody>
              </table>
            </div>

            {/* Presets Section */}
            <div className="mt-6 pt-4 border-t border-black/10">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div className="flex items-center gap-2">
                  <Bookmark size={14} className="opacity-60" />
                  <span className="text-xs uppercase font-serif italic">Saved Presets</span>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                  <input 
                    type="text"
                    placeholder="Preset name..."
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    className="input-brutal text-xs px-2 py-1 flex-1 sm:w-32"
                  />
                  <button 
                    onClick={savePreset}
                    disabled={!presetName.trim()}
                    className="btn-brutal text-xs py-1 px-3 flex items-center gap-1 disabled:opacity-30"
                  >
                    <Save size={12} /> Save
                  </button>
                </div>
              </div>

              {presets.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {presets.map((preset) => (
                    <div 
                      key={preset.id}
                      className="flex items-center gap-1.5 bg-black/5 hover:bg-black/10 border border-black/20 px-2.5 py-1 text-xs"
                    >
                      <button 
                        onClick={() => loadPreset(preset)}
                        className="font-mono text-[11px] hover:underline"
                      >
                        {preset.name} ({preset.responses.length})
                      </button>
                      <button 
                        onClick={() => deletePreset(preset.id)}
                        className="opacity-30 hover:opacity-100 hover:text-red-600 text-[10px]"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Control Panel */}
        <div className="space-y-6 order-1 lg:order-2">
          <section className="bg-white/50 p-6 border border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
            <h2 className="font-serif italic text-xl mb-6 flex justify-between items-center">
              <span>Control Panel</span>
              {pingMs !== null && (
                <span className="text-[10px] font-mono font-normal opacity-60">
                  Ping: {pingMs}ms
                </span>
              )}
            </h2>
            
            <div className="space-y-6">
              <div className="space-y-4">
                <div className="flex justify-between items-center mb-2">
                  <label className="col-header">Time Source</label>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => setTimeSource('local')}
                      className={`text-[10px] uppercase px-2 py-1 border border-black ${timeSource === 'local' ? 'bg-black text-white' : 'opacity-40'}`}
                    >
                      Local
                    </button>
                    <button 
                      onClick={() => setTimeSource('server')}
                      className={`text-[10px] uppercase px-2 py-1 border border-black ${timeSource === 'server' ? 'bg-black text-white' : 'opacity-40'}`}
                    >
                      Server
                    </button>
                  </div>
                </div>

                <div className="flex justify-between items-center mb-2">
                  <label className="col-header">Target Time ({timeSource === 'local' ? 'Local' : 'Server'})</label>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex flex-col items-center gap-1">
                    <input 
                      type="number"
                      min="0" max="23"
                      value={targetH}
                      onChange={(e) => setTargetH(e.target.value)}
                      className="input-brutal text-2xl w-16 text-center p-2"
                    />
                    <span className="text-[8px] uppercase opacity-40">HH</span>
                  </div>
                  <span className="text-2xl font-mono pb-4">:</span>
                  <div className="flex flex-col items-center gap-1">
                    <input 
                      type="number"
                      min="0" max="59"
                      value={targetM}
                      onChange={(e) => setTargetM(e.target.value)}
                      className="input-brutal text-2xl w-16 text-center p-2"
                    />
                    <span className="text-[8px] uppercase opacity-40">MM</span>
                  </div>
                  <span className="text-2xl font-mono pb-4">:</span>
                  <div className="flex flex-col items-center gap-1">
                    <input 
                      type="number"
                      min="0" max="59"
                      value={targetS}
                      onChange={(e) => setTargetS(e.target.value)}
                      className="input-brutal text-2xl w-16 text-center p-2"
                    />
                    <span className="text-[8px] uppercase opacity-40">SS</span>
                  </div>
                </div>

                {/* Quick Shortcuts */}
                <div className="flex gap-1.5 justify-center pt-2">
                  <button 
                    onClick={() => addMinutesToTarget(1)}
                    className="btn-brutal text-[10px] py-1 px-2 opacity-70 hover:opacity-100"
                  >
                    +1 Min
                  </button>
                  <button 
                    onClick={() => addMinutesToTarget(5)}
                    className="btn-brutal text-[10px] py-1 px-2 opacity-70 hover:opacity-100"
                  >
                    +5 Min
                  </button>
                  <button 
                    onClick={setNextTopOfHour}
                    className="btn-brutal text-[10px] py-1 px-2 opacity-70 hover:opacity-100"
                  >
                    Next Hour
                  </button>
                </div>
                
                <div className="mt-4 pt-4 border-t border-black/5">
                  <div className="flex justify-between items-center mb-2">
                    <label className="col-header">Network Lead (ms)</label>
                    <button 
                      onClick={autoSetLeadTime} 
                      className="text-[10px] underline opacity-60 hover:opacity-100 flex items-center gap-1"
                    >
                      <Zap size={10} /> Auto-tune
                    </button>
                  </div>
                  <input 
                    type="number"
                    value={leadTime}
                    onChange={(e) => setLeadTime(e.target.value)}
                    className="input-brutal text-xl w-full text-center p-2"
                    placeholder="250"
                  />
                </div>

                <p className="text-[10px] uppercase opacity-40 mt-4 text-center">Precision: &lt;1ms Busy-Wait + Pre-connect</p>
              </div>

              <div className="pt-4 border-t border-black/10">
                {!isRunning ? (
                  <button 
                    onClick={armSniper}
                    className="btn-brutal w-full py-4 flex items-center justify-center gap-2 bg-black text-white text-lg font-serif italic"
                  >
                    <Play size={18} fill="currentColor" /> Arm Sniper
                  </button>
                ) : (
                  <button 
                    onClick={armSniper}
                    className="btn-brutal w-full py-4 flex items-center justify-center gap-2 bg-red-600 text-white text-lg font-serif italic"
                  >
                    {isArmed && !isProcessing.current ? (
                      <><Square size={18} fill="currentColor" /> Disarm Sniper</>
                    ) : (
                      <><Loader2 size={18} className="animate-spin" /> Sniper Active...</>
                    )}
                  </button>
                )}
              </div>

              {isRunning && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="bg-black text-white p-4 text-center space-y-1"
                >
                  <div className="text-[10px] uppercase tracking-widest opacity-60">Status</div>
                  <div className="text-sm font-mono animate-pulse text-yellow-400">WAITING FOR TARGET...</div>
                  {countdownText && (
                    <div className="text-xs font-mono opacity-80 pt-1 tracking-wider border-t border-white/20 mt-2">
                      Countdown: <span className="text-white font-bold">{countdownText}</span>
                    </div>
                  )}
                </motion.div>
              )}
            </div>
          </section>

          <section className="bg-white/50 p-6 border border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] h-[250px] md:h-[300px] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h2 className="font-serif italic text-xl">System Logs</h2>
              {logs.length > 0 && (
                <button onClick={clearLogs} className="text-[10px] uppercase opacity-40 hover:opacity-100">
                  Clear
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto font-mono text-[10px] space-y-1 opacity-70">
              {logs.length === 0 && <div className="italic opacity-40">No logs yet...</div>}
              {logs.map((log, i) => (
                <div key={i} className="border-b border-black/5 pb-1 leading-relaxed">{log}</div>
              ))}
            </div>
          </section>
        </div>
      </main>

      <footer className="mt-12 text-[10px] uppercase tracking-[0.2em] opacity-30 text-center">
        Precision Automated Submission Engine // Built for Speed
      </footer>
    </div>
  );
}
