import React, { useState, useEffect } from 'react';
import "./ReportForm.css";

function AdminReports() {
    const [reports, setReports] = useState([]);
    const [page, setPage] = useState(1);
    const [pageSize] = useState(2); // Show only 2 reports per page for mobile
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        const token = localStorage.getItem('accessToken');
        if (!token) {
        setError('Not authenticated');
        return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`${process.env.REACT_APP_API_URL}/api/list_reports?page=${page}&pageSize=${pageSize}`, {
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
        },
    })
        .then(async (res) => {
            if (!res.ok) {
                const txt = await res.text();
                throw new Error(`${res.status} ${txt}`);
            }
            return res.json();
        })
        .then((data) => {
            if (cancelled) return;
            setReports(data.reports || []);
            setTotal(data.total || 0);
            setLoading(false);
        })
        .catch((err) => {
            if (cancelled) return;
            setError(err.message || 'Failed to load');
            setLoading(false);
        });

        return () => {
            cancelled = true;
        };
    }, [page, pageSize]);

    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    const prev = () => setPage((p) => Math.max(1, p - 1));
    const next = () => setPage((p) => Math.min(totalPages, p + 1));

    // Mobile-friendly simple list
    return (
        <div className="admin-reports">
            <h2>Reports</h2>

            {loading && <div className="loading-message">Loading…</div>}
            {error && <div className="error-message">{error}</div>}

            {!loading && !error && (
            <div>
                <div className="report-meta">
                Page {page} of {totalPages} — {total} total
                </div>

                <ul className="report-list">
                    {reports.map((r) => (
                        <li key={r.id} className="report-item">
                        <div className="report-item-time">
                            {new Date(r.report_time).toLocaleString()}
                        </div>
                        <div className="report-item-description">{r.description}</div>
                        <div className="report-item-location"><b>Location:</b> {r.location}</div>
                        {r.boat_name && (
                            <div className="report-item-boat"><b>Boat Name/ID:</b> {r.boat_name}</div>
                        )}
                        {r.boat_details && (
                            <div className="report-item-boat-details"><b>Boat Details:</b> {r.boat_details}</div>
                        )}
                        {r.num_people !== undefined && (
                            <div className="report-item-num-people"><b>Number of People:</b> {r.num_people}</div>
                        )}
                        {r.media && (
                            <div className="report-item-media">
                            <b>Media:</b> <span>(file attached)</span>
                            {/* For images: <img src={`data:image/jpeg;base64,${r.media}`} alt="Report media" /> */}
                            </div>
                        )}
                        </li>
                    ))}
                </ul>

                <div className="pagination">
                    <button onClick={prev} disabled={page <= 1}>
                        Prev
                    </button>
                    <span className="page-indicator">{page} / {totalPages}</span>
                    <button onClick={next} disabled={page >= totalPages}>
                        Next
                    </button>
                </div>

            </div>
            )}
        </div>
    );

}

export default AdminReports;
