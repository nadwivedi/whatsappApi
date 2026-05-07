import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Plus, Trash2, Key, Link2, X, Settings, Check, Power, RefreshCw, Calendar } from 'lucide-react';


const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5005/admin/api';

function App() {
  const getDefaultExpiry = () => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().split('T')[0];
  };

  const [keys, setKeys] = useState([]);
  const [organizationName, setOrganizationName] = useState('');
  const [validUpto, setValidUpto] = useState(getDefaultExpiry());
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  
  const [activeTab, setActiveTab] = useState('keys'); // 'keys' or 'messages'
  const [messageLogs, setMessageLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');

  
  const formatDate = (dateString) => {
    if (!dateString) return 'No Expiry';
    const date = new Date(dateString);
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
  };

  
  // State for editing session limits
  const [editingSession, setEditingSession] = useState(null);
  const [editLimits, setEditLimits] = useState({ hourly: 0, daily: 0 });

  // State for renewing keys
  const [renewingId, setRenewingId] = useState(null);
  const [newExpiry, setNewExpiry] = useState('');

  useEffect(() => {
    fetchKeys();
    if (activeTab === 'messages') {
        fetchMessages();
    }
  }, [activeTab, statusFilter]);

  const fetchMessages = async () => {
    setLogsLoading(true);
    try {
      if (keys.length > 0) {
        const res = await axios.get(`${import.meta.env.VITE_API_URL || 'http://localhost:5005'}/api/v1/messages`, {
            headers: { 'x-api-key': keys[0].key },
            params: { status: statusFilter === 'all' ? null : statusFilter }
        });
        setMessageLogs(res.data.messages);
      }
      setLogsLoading(false);
    } catch (err) {
      console.error('Error fetching messages', err);
      setLogsLoading(false);
    }
  };

  const fetchKeys = async () => {
    try {
      const res = await axios.get(`${API_URL}/keys`);
      setKeys(res.data);
      setLoading(false);
    } catch (err) {
      console.error('Error fetching keys', err);
      setLoading(false);
    }
  };

  const createKey = async (e) => {
    e.preventDefault();
    if (!organizationName) return;
    try {
      await axios.post(`${API_URL}/keys`, { organizationName, validUpto: validUpto || null });
      setOrganizationName('');
      setValidUpto(getDefaultExpiry());
      setShowModal(false);
      fetchKeys();
    } catch (err) {
      console.error('Error creating key', err);
    }
  };

  const revokeKey = async (id) => {
    if (!window.confirm('Are you sure you want to completely revoke this API key? This will instantly disconnect ALL their active WhatsApp sessions.')) return;
    try {
      await axios.delete(`${API_URL}/keys/${id}`);
      fetchKeys();
    } catch (err) {
      console.error('Error revoking key', err);
    }
  };

  const startEditingLimits = (sess) => {
    setEditingSession(sess.sessionId);
    setEditLimits({ hourly: sess.hourlyLimit, daily: sess.dailyLimit });
  };

  const handleUpdateLimits = async (sessionId) => {
    try {
      await axios.patch(`${API_URL}/keys/sessions/${sessionId}`, {
        hourlyLimit: parseInt(editLimits.hourly),
        dailyLimit: parseInt(editLimits.daily)
      });
      setEditingSession(null);
      fetchKeys();
    } catch (err) {
      console.error('Error updating limits', err);
      alert('Failed to update limits');
    }
  };

  const toggleStatus = async (id) => {
    try {
      await axios.patch(`${API_URL}/keys/${id}/status`);
      fetchKeys();
    } catch (err) {
      console.error('Error toggling status', err);
    }
  };

  const handleRenew = async (id) => {
    if (!newExpiry) return;
    try {
      await axios.patch(`${API_URL}/keys/${id}/renew`, { validUpto: newExpiry });
      setRenewingId(null);
      setNewExpiry('');
      fetchKeys();
    } catch (err) {
      console.error('Error renewing key', err);
    }
  };

  const deleteSession = async (sessionId, apiKey) => {
    if (!window.confirm('Are you sure you want to delete this session?')) return;
    try {
      await axios.delete(`${API_URL}/sessions/${sessionId}`, {
        headers: { 'x-api-key': apiKey }
      });
      fetchKeys();
    } catch (err) {
      console.error('Error deleting session', err);
    }
  };

  const reconnectSession = async (sessionId, apiKey) => {
    try {
      const res = await axios.post(`${API_URL}/sessions/${sessionId}/reconnect`, {}, {
        headers: { 'x-api-key': apiKey }
      });
      if (res.data.qr) {
          alert('Session needs re-scanning. Please check QR.');
      } else {
          alert('Session already connected.');
      }
      fetchKeys();
    } catch (err) {
      console.error('Error reconnecting session', err);
    }
  };

  return (
    <div className="app-wrapper">
      <header>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', maxWidth: '1200px', margin: '0 auto' }}>
          <div>
            <h1>WhatsApp API Manager</h1>
            <p>Distribute messages across multiple phones with safety limits.</p>
          </div>
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>
            <Plus size={18} /> New Key
          </button>
        </div>
        
        <div className="tab-container" style={{ maxWidth: '1200px', margin: '1rem auto 0 auto', display: 'flex', gap: '2rem' }}>
            <button 
                className={`tab-btn ${activeTab === 'keys' ? 'active' : ''}`}
                onClick={() => setActiveTab('keys')}
                style={{ background: 'none', border: 'none', padding: '0.5rem 0', cursor: 'pointer', color: activeTab === 'keys' ? 'white' : 'rgba(255,255,255,0.6)', borderBottom: activeTab === 'keys' ? '2px solid white' : 'none', fontWeight: 600, fontSize: '0.9rem' }}
            >
                API Credentials
            </button>
            <button 
                className={`tab-btn ${activeTab === 'messages' ? 'active' : ''}`}
                onClick={() => setActiveTab('messages')}
                style={{ background: 'none', border: 'none', padding: '0.5rem 0', cursor: 'pointer', color: activeTab === 'messages' ? 'white' : 'rgba(255,255,255,0.6)', borderBottom: activeTab === 'messages' ? '2px solid white' : 'none', fontWeight: 600, fontSize: '0.9rem' }}
            >
                Message Logs
            </button>
        </div>
      </header>

      <main>
        {activeTab === 'keys' ? (
          <>
          <div className="section-header">
            <h2 className="section-title">Active Organizations</h2>
          </div>

        {loading ? (
          <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
            <p style={{ color: 'var(--text-secondary)' }}>Loading credentials...</p>
          </div>
        ) : keys.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '4rem' }}>
            <Key size={48} color="var(--border-color)" style={{ marginBottom: '1rem' }} />
            <p style={{ color: 'var(--text-secondary)' }}>No API Keys generated yet.</p>
            <button className="btn btn-outline" style={{ marginTop: '1.5rem' }} onClick={() => setShowModal(true)}>
              Generate your first key
            </button>
          </div>
        ) : (
          <div className="keys-grid">
            {keys.map((k) => {
              const activeSessions = k.sessions ? k.sessions.filter(s => s.whatsappConnected) : [];
              const isExpired = k.validUpto && new Date() > new Date(k.validUpto);
              
              return (
                <div key={k._id} className="card key-card" style={{ opacity: isExpired || !k.isActive ? 0.6 : 1 }}>
                  <div className="key-header">
                    <div>
                      <h3 className="client-name">{k.organizationName}</h3>
                      {k.validUpto && (
                        <p className="expiry-text" style={{ color: isExpired ? 'var(--danger)' : 'var(--text-secondary)' }}>
                          Valid Upto: {formatDate(k.validUpto)} {isExpired && '(Expired)'}
                        </p>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                      <span className={`status-badge ${activeSessions.length > 0 && !isExpired && k.isActive ? 'status-connected' : 'status-disconnected'}`}>
                        {!k.isActive ? 'Deactivated' : activeSessions.length > 0 ? `${activeSessions.length} Online` : 'Offline'}
                      </span>
                      <div style={{ display: 'flex', gap: '8px' }}>
                         <button 
                            className="close-btn" 
                            title={k.isActive ? "Deactivate Key" : "Activate Key"}
                            onClick={() => toggleStatus(k._id)}
                            style={{ color: k.isActive ? 'var(--text-secondary)' : 'var(--success)' }}
                         >
                            <Power size={14} />
                         </button>
                         <button 
                            className="close-btn" 
                            title="Renew Expiry"
                            onClick={() => {
                                setRenewingId(k._id);
                                setNewExpiry(k.validUpto ? k.validUpto.split('T')[0] : '');
                            }}
                         >
                            <RefreshCw size={14} />
                         </button>
                      </div>
                    </div>
                  </div>
                  
                  {renewingId === k._id && (
                    <div style={{ background: '#f9fafb', padding: '12px', borderRadius: '8px', marginBottom: '12px', border: '1px solid var(--border-color)' }}>
                        <label style={{ fontSize: '0.75rem', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Renew Expiry Date</label>
                        <div style={{ display: 'flex', gap: '8px' }}>
                            <input 
                                type="date" 
                                className="input-field" 
                                style={{ padding: '4px 8px', marginBottom: 0, flex: 1 }}
                                value={newExpiry}
                                onChange={(e) => setNewExpiry(e.target.value)}
                            />
                            <button className="btn btn-primary" style={{ padding: '6px' }} onClick={() => handleRenew(k._id)}>
                                <Check size={14} />
                            </button>
                            <button className="btn btn-outline" style={{ padding: '6px' }} onClick={() => setRenewingId(null)}>
                                <X size={14} />
                            </button>
                        </div>
                    </div>
                  )}

                  <div className="key-string-wrapper">
                    <div className="key-string">{k.key}</div>
                  </div>

                  <div className="sessions-list">
                    <h4 style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.025em' }}>
                      Active Phones ({activeSessions.length})
                    </h4>
                    {activeSessions.length === 0 ? (
                      <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', opacity: 0.6 }}>No active sessions.</span>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        {activeSessions.map((sess, idx) => (
                          <div key={sess.sessionId} className="session-item" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '4px', marginBottom: '12px', borderBottom: '1px solid #f3f4f6', paddingBottom: '12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', justifyContent: 'space-between' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <Link2 size={14} /> 
                                <span style={{ fontWeight: 500 }}>{sess.whatsappNumber}</span> 
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>(Sess {idx+1})</span>
                              </div>
                               <div style={{ display: 'flex', gap: '4px' }}>
                                <button 
                                    className="close-btn" 
                                    title="Reconnect / Relogin"
                                    style={{ padding: '2px', color: sess.connected ? 'var(--text-secondary)' : 'var(--primary-color)' }} 
                                    onClick={() => reconnectSession(sess.sessionId, k.key)}
                                >
                                    <RefreshCw size={14} />
                                </button>
                                <button 
                                    className="close-btn" 
                                    title="Session Settings"
                                    style={{ padding: '2px' }} 
                                    onClick={() => editingSession === sess.sessionId ? setEditingSession(null) : startEditingLimits(sess)}
                                >
                                    <Settings size={14} />
                                </button>
                                <button 
                                    className="close-btn" 
                                    title="Delete Session"
                                    style={{ padding: '2px', color: 'var(--danger)' }} 
                                    onClick={() => deleteSession(sess.sessionId, k.key)}
                                >
                                    <X size={14} />
                                </button>
                              </div>
                            </div>
                            
                            {editingSession === sess.sessionId ? (
                              <div style={{ width: '100%', background: '#f9fafb', padding: '8px', borderRadius: '8px', marginTop: '4px' }}>
                                <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
                                  <div style={{ flex: 1 }}>
                                    <label style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Hourly Limit</label>
                                    <input 
                                      type="number" 
                                      className="input-field" 
                                      style={{ padding: '4px 8px', marginBottom: 0 }}
                                      value={editLimits.hourly}
                                      onChange={(e) => setEditLimits({...editLimits, hourly: e.target.value})}
                                    />
                                  </div>
                                  <div style={{ flex: 1 }}>
                                    <label style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Daily Limit</label>
                                    <input 
                                      type="number" 
                                      className="input-field" 
                                      style={{ padding: '4px 8px', marginBottom: 0 }}
                                      value={editLimits.daily}
                                      onChange={(e) => setEditLimits({...editLimits, daily: e.target.value})}
                                    />
                                  </div>
                                  <button className="btn btn-primary" style={{ padding: '6px' }} onClick={() => handleUpdateLimits(sess.sessionId)}>
                                    <Check size={14} />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div style={{ width: '100%', marginTop: '4px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>
                                    <span>Hourly: {sess.sentThisHour} / {sess.hourlyLimit}</span>
                                    <span>{Math.round((sess.sentThisHour / sess.hourlyLimit) * 100)}%</span>
                                  </div>
                                  <div style={{ height: '4px', background: '#f3f4f6', borderRadius: '2px', overflow: 'hidden' }}>
                                    <div style={{ 
                                      height: '100%', 
                                      background: sess.sentThisHour >= sess.hourlyLimit ? 'var(--danger)' : 'var(--success)', 
                                      width: `${Math.min((sess.sentThisHour / sess.hourlyLimit) * 100, 100)}%`,
                                      transition: 'width 0.3s ease'
                                     }}></div>
                                  </div>
                                  {sess.hourlyResetAt && (
                                    <div style={{ fontSize: '0.6rem', color: 'var(--text-secondary)', marginTop: '2px', textAlign: 'right' }}>
                                      Window ends: {new Date(sess.hourlyResetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </div>
                                  )}
                                </div>

                                <div style={{ width: '100%', marginTop: '4px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>
                                    <span>Daily: {sess.sentToday} / {sess.dailyLimit}</span>
                                    <span>{Math.round((sess.sentToday / sess.dailyLimit) * 100)}%</span>
                                  </div>
                                  <div style={{ height: '4px', background: '#f3f4f6', borderRadius: '2px', overflow: 'hidden' }}>
                                    <div style={{ 
                                      height: '100%', 
                                      background: sess.sentToday >= sess.dailyLimit ? 'var(--danger)' : 'var(--success)', 
                                      width: `${Math.min((sess.sentToday / sess.dailyLimit) * 100, 100)}%`,
                                      transition: 'width 0.3s ease'
                                     }}></div>
                                  </div>
                                  {sess.dailyResetAt && (
                                    <div style={{ fontSize: '0.6rem', color: 'var(--text-secondary)', marginTop: '2px', textAlign: 'right' }}>
                                      Window ends: {new Date(sess.dailyResetAt).toLocaleDateString()} {new Date(sess.dailyResetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </div>
                                  )}
                                </div>

                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ marginTop: 'auto', paddingTop: '0.5rem' }}>
                    <button className="btn btn-danger" onClick={() => revokeKey(k._id)} style={{ width: '100%', justifyContent: 'center' }}>
                      <Trash2 size={16} /> Revoke Key
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </>
        ) : (
          <div className="message-logs-view">
             <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Recent Messages</h2>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                    {['all', 'pending', 'processing', 'sent', 'failed'].map(s => (
                        <button 
                            key={s}
                            onClick={() => setStatusFilter(s)}
                            style={{ 
                                padding: '4px 12px', 
                                borderRadius: '20px', 
                                fontSize: '0.75rem', 
                                border: '1px solid var(--border-color)',
                                background: statusFilter === s ? 'var(--primary-color)' : 'white',
                                color: statusFilter === s ? 'white' : 'var(--text-secondary)',
                                cursor: 'pointer',
                                textTransform: 'capitalize'
                            }}
                        >
                            {s}
                        </button>
                    ))}
                </div>
             </div>

             {logsLoading ? (
                 <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
                    <p style={{ color: 'var(--text-secondary)' }}>Loading messages...</p>
                 </div>
             ) : messageLogs.length === 0 ? (
                 <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
                    <p style={{ color: 'var(--text-secondary)' }}>No messages found matching your filter.</p>
                 </div>
             ) : (
                 <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
                        <thead style={{ background: '#f9fafb', borderBottom: '1px solid var(--border-color)' }}>
                            <tr>
                                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Recipient</th>
                                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Message</th>
                                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Status</th>
                                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Time</th>
                            </tr>
                        </thead>
                        <tbody>
                            {messageLogs.map(m => (
                                <tr key={m._id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                    <td style={{ padding: '12px 16px', fontWeight: 500 }}>{m.toNumber}</td>
                                    <td style={{ padding: '12px 16px', color: 'var(--text-secondary)', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {m.messageBody}
                                    </td>
                                    <td style={{ padding: '12px 16px' }}>
                                        <span className={`status-badge status-${m.status}`} style={{ fontSize: '0.65rem' }}>
                                            {m.status}
                                        </span>
                                        {m.error && <p style={{ fontSize: '0.6rem', color: 'var(--danger)', marginTop: '2px' }}>{m.error}</p>}
                                    </td>
                                    <td style={{ padding: '12px 16px', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                                        {new Date(m.createdAt).toLocaleString()}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                 </div>
             )}
          </div>
        )}
      </main>



      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Generate Distributed Key</h2>
              <button className="close-btn" onClick={() => setShowModal(false)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={createKey}>
              <div className="input-group">
                <label className="label">Organization / Company Name</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="e.g. Acme Corp"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  required
                />
              </div>
              <div className="input-group">
                <label className="label">Expiry Date (Optional)</label>
                <input
                  type="date"
                  className="input-field"
                  value={validUpto}
                  onChange={(e) => setValidUpto(e.target.value)}
                />
              </div>
              <div style={{ marginTop: '2rem', display: 'flex', gap: '1rem' }}>
                <button type="button" className="btn btn-outline" style={{ flex: 1, justifyContent: 'center' }} onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" style={{ flex: 2, justifyContent: 'center' }} disabled={!organizationName}>
                  Generate Key
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

