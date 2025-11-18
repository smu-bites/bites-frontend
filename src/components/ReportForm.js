import React, { useState, useEffect, useRef, useCallback } from "react";
import { addReport, getAllReports, putReport, getPendingReports } from "../utils/reportCache";

export default function ReportForm() {
  // Step control
  const [step, setStep] = useState(1);

  // Incident Details
  const [reportTime, setReportTime] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");

  // Suspect Details
  const [boatName, setBoatName] = useState("");
  const [boatDetails, setBoatDetails] = useState("");
  const [numPeople, setNumPeople] = useState("");
  const [media, setMedia] = useState(null);

  // Message
  const [message, setMessage] = useState("");
  // Modal control for viewing cached reports
  const [isCacheModalOpen, setIsCacheModalOpen] = useState(false);
  // Report cache loaded from IndexedDB for resilience across reloads
  // Each item: { id, createdAt, data: {report_time, location, ...}, media, status: 'submitted'|'pending'|'submitting', lastError }
  const [reportCache, setReportCache] = useState([]);
  const retryIntervalRef = useRef(null);
  const isMountedRef = useRef(true);
  const reportCacheRef = useRef([]);

  // Handle file upload
  const handleMediaChange = (e) => {
    setMedia(e.target.files[0]);
  };

  // Submit handler for final step
  const handleSubmit = async (e) => {
    e.preventDefault();
    // Build report payload in JS object so we can cache it in memory
    const reportId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const reportObj = {
      id: reportId,
      createdAt: new Date().toISOString(),
      data: {
        report_time: reportTime,
        location,
        description,
        boat_name: boatName,
        boat_details: boatDetails,
        num_people: numPeople,
      },
      media: media || null,
      status: "submitting",
      lastError: null,
    };

    // Add to cache (optimistic) and persist to IndexedDB
    setReportCache((prev) => [reportObj, ...prev]);
    setMessage("Submitting report...");
    addReport(reportObj).catch((err) => console.warn("Failed to persist report to IDB:", err));

    // Attempt to submit; this will update the cache item status and persist changes
    trySubmit(reportObj);
  };

  // utility to update a cache item by id
  // update UI state and persist change to IndexedDB
  const updateCacheItem = (id, patch) => {
    // merge in-memory state
    setReportCache((prev) => {
      const next = prev.map((it) => (it.id === id ? { ...it, ...patch } : it));
      return next;
    });
    // persist merged item (use latest from ref if possible)
    const existing = reportCacheRef.current.find((it) => it.id === id) || {};
    const merged = { ...existing, ...patch };
    putReport(merged).catch((err) => console.warn("Failed to persist update to IDB:", err));
  };

  // submit a single cached report to server
  const trySubmit = useCallback(async (report) => {
    updateCacheItem(report.id, { status: "submitting", lastError: null });
    const token = localStorage.getItem("accessToken");
    const formData = new FormData();
    const d = report.data || {};
    formData.append("report_time", d.report_time || "");
    formData.append("location", d.location || "");
    formData.append("description", d.description || "");
    formData.append("boat_name", d.boat_name || "");
    formData.append("boat_details", d.boat_details || "");
    formData.append("num_people", d.num_people || "");
    if (report.media) formData.append("media", report.media);

    try {
      const res = await fetch(`${process.env.REACT_APP_API_URL}/api/reports`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      if (res.ok) {
        updateCacheItem(report.id, { status: "submitted", lastError: null });
        // Also clear the form if this was the most recent submission
        // check if the report id is the latest (first) in cache
        setReportTime("");
        setLocation("");
        setDescription("");
        setBoatName("");
        setBoatDetails("");
        setNumPeople("");
        setMedia(null);
        setStep(1);
        setMessage("Report submitted successfully!");
      } else {
        let errMsg = "Server error";
        try {
          const data = await res.json();
          errMsg = data.error || errMsg;
        } catch {
          errMsg = await res.text();
        }
  updateCacheItem(report.id, { status: "pending", lastError: errMsg });
        setMessage(`Submission failed: ${errMsg}`);
        ensureRetryLoop();
      }
    } catch (err) {
      // network or other failure
      const errMsg = err && err.message ? err.message : "Network error";
      console.warn("Submit failed:", err);
      updateCacheItem(report.id, { status: "pending", lastError: errMsg });
      setMessage(`Submission failed: ${errMsg}`);
      ensureRetryLoop();
    }
  }, []);

  // Retry pending reports every minute. Start only if not already running.
  const ensureRetryLoop = useCallback(() => {
    if (retryIntervalRef.current) return;
    // try every 60s
    retryIntervalRef.current = setInterval(async () => {
      try {
        const pending = await getPendingReports();
        pending.forEach((p) => trySubmit(p));
      } catch (err) {
        console.warn("Failed to read pending reports from IDB:", err);
      }
    }, 60 * 1000);
  }, [trySubmit]);

  // Clean up interval when no pending reports remain
  useEffect(() => {
    const hasPending = reportCache.some((it) => it.status === "pending");
    if (!hasPending && retryIntervalRef.current) {
      clearInterval(retryIntervalRef.current);
      retryIntervalRef.current = null;
    }
    // keep ref in sync for persistence helpers
    reportCacheRef.current = reportCache;
  }, [reportCache]);

  // cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    // on mount, load persisted reports
    (async () => {
      try {
        const items = await getAllReports();
        setReportCache(items);
        // if there are any pending items, start retry loop
        if (items.some((it) => it.status === "pending")) ensureRetryLoop();
      } catch (err) {
        // IndexedDB may be unsupported in some incognito modes; keep working in-memory
        console.warn("Could not load persisted reports:", err);
      }
    })();

    return () => {
      isMountedRef.current = false;
      if (retryIntervalRef.current) {
        clearInterval(retryIntervalRef.current);
        retryIntervalRef.current = null;
      }
    };
  }, []);

  // Close modal on ESC
  useEffect(() => {
    if (!isCacheModalOpen) return;
    const onKey = (e) => {
      if (e.key === "Escape") setIsCacheModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isCacheModalOpen]);

  const pendingCount = reportCache.filter((it) => it.status === "pending").length;

  return (
    <div className="report-form-container">
      <form
        className="report-form"
        onSubmit={step === 2 ? handleSubmit : (e) => { e.preventDefault(); setStep(2); }}
        encType={step === 2 ? "multipart/form-data" : undefined}
      >
        {step === 1 ? (
          <>
            <h2>Report Illegal Fishing</h2>
            <div className="form-group">
              <label htmlFor="report-time">Time & Date:</label>
              <input
                id="report-time"
                type="datetime-local"
                value={reportTime}
                onChange={(e) => setReportTime(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="location">Location:</label>
              <input
                id="location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="description">Description:</label>
              <textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </div>
            <button
              type="button"
              onClick={() => setStep(2)}
            >
              Next
            </button>
          </>
        ) : (
          <>
            <div style={{ position: "relative", marginBottom: 24, height: 36 }}>
              <button
                type="button"
                aria-label="Back"
                onClick={() => setStep(1)}
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  zIndex: 2,
                  background: "#fff",
                  border: "1px solid #ddd",
                  borderRadius: "50%",
                  width: 36,
                  height: 36,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.07)",
                  cursor: "pointer"
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#222" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
              </button>
              {/* Mirrored icon button on the right to open reports modal */}
              <button
                type="button"
                aria-label="Open report submissions status"
                onClick={() => setIsCacheModalOpen(true)}
                title="Report submissions"
                style={{
                  position: "absolute",
                  right: 0,
                  top: 0,
                  zIndex: 2,
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  border: "1px solid #ddd",
                  background: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.07)",
                  cursor: "pointer",
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#222" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 21 6"/>
                  <polyline points="3 12 21 12"/>
                  <polyline points="3 18 21 18"/>
                </svg>
                {pendingCount > 0 && (
                  <span style={{
                    position: "absolute",
                    top: -4,
                    right: -4,
                    background: "#d33",
                    color: "#fff",
                    fontSize: 11,
                    lineHeight: "16px",
                    minWidth: 16,
                    height: 16,
                    borderRadius: 8,
                    textAlign: "center",
                    padding: "0 4px",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.25)",
                  }}>{pendingCount}</span>
                )}
              </button>
              <h2
                style={{
                  margin: 0,
                  fontSize: 28,
                  fontWeight: "bold",
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: "100%",
                  textAlign: "center",
                  zIndex: 1
                }}
              >Suspect Details</h2>
            </div>
            <div className="form-group">
              <label htmlFor="boat-name">Boat Name or ID:</label>
              <input
                id="boat-name"
                type="text"
                value={boatName}
                onChange={(e) => setBoatName(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="boat-details">Other details of the boat:</label>
              <textarea
                id="boat-details"
                value={boatDetails}
                onChange={(e) => setBoatDetails(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="num-people">Number of people on the boat:</label>
              <input
                id="num-people"
                type="number"
                min="1"
                value={numPeople}
                onChange={(e) => setNumPeople(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="media">Upload photo/video:</label>
              <label htmlFor="media" className="file-upload-label">
                <svg width="20" height="20" fill="none" stroke="#222" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                Upload
              </label>
              <input
                id="media"
                type="file"
                accept="image/*,video/*"
                onChange={handleMediaChange}
                style={{ display: "none" }}
              />
              {media && <span className="file-chosen">{media.name}</span>}
            </div>
            <button
              type="submit"
            >
              Submit Report
            </button>
          </>
        )}
        {message && (
          <p className={`message ${message.toLowerCase().includes("error") ? "error" : ""}`}>
            {message}
          </p>
        )}
      </form>
      {/* Modal for report cache */}
      {isCacheModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reports-modal-title"
          onClick={() => setIsCacheModalOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1100,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(720px, 92vw)",
              maxHeight: "80vh",
              background: "#fff",
              borderRadius: 10,
              boxShadow: "0 12px 32px rgba(0,0,0,0.25)",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div style={{ padding: 14, borderBottom: "1px solid #eee", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <h3 id="reports-modal-title" style={{ margin: 0, fontSize: 18 }}>Report submissions</h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setIsCacheModalOpen(false)}
                autoFocus
                style={{
                  border: "1px solid #ddd",
                  background: "#fff",
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#222" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <div style={{ padding: 14, overflow: "auto" }}>
              {reportCache.length === 0 ? (
                <p style={{ color: "#666", margin: 0 }}>No reports created yet.</p>
              ) : (
                <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                  {reportCache.map((r) => (
                    <li key={r.id} style={{ padding: "10px 0", borderBottom: "1px solid #f3f3f3", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, color: "#333", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {(r.data?.location || "No location")} · {new Date(r.createdAt).toLocaleString()}
                        </div>
                        <div style={{ fontSize: 13, color: "#444", marginTop: 4, overflow: "hidden", textOverflow: "ellipsis" }}>
                          {(r.data?.description || "-")}
                        </div>
                        {r.lastError && <div style={{ marginTop: 6, color: "#a33", fontSize: 12 }}>Error: {r.lastError}</div>}
                      </div>
                      <div style={{ marginLeft: 12, textAlign: "right", minWidth: 140 }}>
                        <div style={{ marginBottom: 6 }}>
                          {r.status === "submitted" && <span style={{ color: "#0a8", fontWeight: 700 }}>Submitted</span>}
                          {r.status === "pending" && <span style={{ color: "#d88", fontWeight: 700 }}>Pending</span>}
                          {r.status === "submitting" && <span style={{ color: "#888", fontWeight: 700 }}>Submitting…</span>}
                        </div>
                        <div>
                          {r.status === "pending" && (
                            <button
                              type="button"
                              onClick={() => trySubmit(r)}
                              style={{ padding: "6px 8px", fontSize: 12, cursor: "pointer" }}
                            >
                              Retry now
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}