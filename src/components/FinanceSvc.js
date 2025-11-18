import React, { useState } from "react";
import "./FinanceSvc.css";

export default function FinanceSvc() {
  const [activeTab, setActiveTab] = useState('balance');
  const [showLoanForm, setShowLoanForm] = useState(false);
  const [loanAmount, setLoanAmount] = useState('');
  const [loanPurpose, setLoanPurpose] = useState('');
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  const balance = 25369;
  const balanceGrowth = 8; // percentage

  const quickTransferContacts = [
    { name: 'Add', avatar: '+', isAdd: true },
    { name: 'Maria', avatar: 'https://i.pravatar.cc/150?img=1' },
    { name: 'Juan', avatar: 'https://i.pravatar.cc/150?img=3' },
    { name: 'Rosa', avatar: 'https://i.pravatar.cc/150?img=5' },
  ];

  const loans = [
    { id: 1, purpose: 'Fishing Equipment', amount: 15000, date: '2024-10-15', status: 'approved' },
    { id: 2, purpose: 'Boat Repair', amount: 8000, date: '2024-09-20', status: 'paid' },
  ];

  const transactions = [
    { id: 1, type: 'catch_sale', description: 'Fish Sale - 50kg Lapu-lapu', amount: 12500, date: '2024-10-20' },
    { id: 2, type: 'expense', description: 'Fuel Purchase', amount: -3200, date: '2024-10-19' },
    { id: 3, type: 'loan', description: 'Loan Repayment', amount: -2000, date: '2024-10-15' },
  ];

  const handleLoanSubmit = (e) => {
    e.preventDefault();
    setShowSuccessModal(true);
    setShowLoanForm(false);
    setLoanAmount('');
    setLoanPurpose('');
  };

  if (showLoanForm) {
    return (
      <div className="finance-detail-container">
        <div className="finance-detail-header">
          <button className="finance-back-btn" onClick={() => setShowLoanForm(false)}>
            <svg width="24" height="24" fill="none" stroke="#222" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
          </button>
          <h2 className="finance-detail-title">Request a Loan</h2>
          <div></div>
        </div>

        <form className="loan-request-form" onSubmit={handleLoanSubmit}>
          <div className="finance-form-group">
            <label>Loan Amount (₱)</label>
            <input
              type="number"
              value={loanAmount}
              onChange={(e) => setLoanAmount(e.target.value)}
              placeholder="Enter amount"
              required
            />
          </div>
          <div className="finance-form-group">
            <label>Purpose</label>
            <select
              value={loanPurpose}
              onChange={(e) => setLoanPurpose(e.target.value)}
              required
            >
              <option value="">Select purpose</option>
              <option value="equipment">Fishing Equipment</option>
              <option value="fuel">Fuel & Supplies</option>
              <option value="boat">Boat Repair/Purchase</option>
              <option value="net">Fishing Nets</option>
              <option value="other">Other</option>
            </select>
          </div>
          <button type="submit" className="loan-submit-btn">
            Submit Request
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="finance-container">
      <div className="finance-account-header">
        <h1 className="account-title">Your Account</h1>
        <div className="account-tabs">
          <button 
            className={`account-tab ${activeTab === 'balance' ? 'active' : ''}`}
            onClick={() => setActiveTab('balance')}
          >
            My Balance
          </button>
          <button 
            className={`account-tab ${activeTab === 'loans' ? 'active' : ''}`}
            onClick={() => setActiveTab('loans')}
          >
            Loans
          </button>
          <button 
            className={`account-tab ${activeTab === 'transactions' ? 'active' : ''}`}
            onClick={() => setActiveTab('transactions')}
          >
            Transactions
          </button>
        </div>
      </div>

      {activeTab === 'balance' && (
        <>
          <div className="wallet-section">
            <h2 className="wallet-title">Wallet</h2>
            <div className="wallet-card">
              <div className="card-chip">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                  <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
                </svg>
              </div>
              <div className="card-contactless">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                  <path d="M9 8c0 6 6 6 6 12M6 8c0 9 9 9 9 16M12 8v8"/>
                </svg>
              </div>
              <div className="card-number">1234 5678 9000 0000</div>
              <div className="card-footer">
                <div className="card-holder">
                  <div className="card-label">CARD HOLDER</div>
                  <div className="card-name">RAUL B OLIVEIRA</div>
                </div>
                <div className="card-expiry">
                  <div className="card-label">VALID THRU</div>
                  <div className="card-date">05/24</div>
                </div>
                <div className="card-logo">
                  <div className="mastercard-logo">
                    <div className="circle circle-red"></div>
                    <div className="circle circle-orange"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="balance-card">
            <div className="balance-header">
              <span className="balance-label">Total Balance</span>
              <span className="balance-growth">+{balanceGrowth}%</span>
            </div>
            <div className="balance-amount">₱{balance.toLocaleString()}</div>
          </div>

          <div className="quick-transfer-section">
            <h3 className="quick-transfer-title">Quick Transfer</h3>
            <div className="quick-transfer-contacts">
              {quickTransferContacts.map((contact, index) => (
                <div key={index} className="contact-item">
                  {contact.isAdd ? (
                    <div className="contact-avatar add-contact">
                      <span>+</span>
                    </div>
                  ) : (
                    <img src={contact.avatar} alt={contact.name} className="contact-avatar" />
                  )}
                </div>
              ))}
            </div>
          </div>

          <button className="request-loan-btn" onClick={() => setShowLoanForm(true)}>
            Request a loan
          </button>
        </>
      )}

      {activeTab === 'loans' && (
        <div className="loans-section">
          <h2 className="section-title">Your Loans</h2>
          <div className="loans-list">
            {loans.map((loan) => (
              <div key={loan.id} className="loan-item">
                <div className="loan-info">
                  <div className="loan-purpose">{loan.purpose}</div>
                  <div className="loan-date">{new Date(loan.date).toLocaleDateString()}</div>
                </div>
                <div className="loan-details">
                  <div className="loan-amount">₱{loan.amount.toLocaleString()}</div>
                  <span className={`loan-status ${loan.status}`}>
                    {loan.status === 'approved' ? '✓ Approved' : '✓ Paid'}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <button className="request-loan-btn" onClick={() => setShowLoanForm(true)}>
            Request a loan
          </button>
        </div>
      )}

      {activeTab === 'transactions' && (
        <div className="transactions-section">
          <h2 className="section-title">Recent Transactions</h2>
          <div className="transactions-list">
            {transactions.map((transaction) => (
              <div key={transaction.id} className="transaction-item">
                <div className="transaction-icon">
                  {transaction.type === 'catch_sale' && '🐟'}
                  {transaction.type === 'expense' && '⛽'}
                  {transaction.type === 'loan' && '💰'}
                </div>
                <div className="transaction-info">
                  <div className="transaction-desc">{transaction.description}</div>
                  <div className="transaction-date">{new Date(transaction.date).toLocaleDateString()}</div>
                </div>
                <div className={`transaction-amount ${transaction.amount < 0 ? 'negative' : 'positive'}`}>
                  {transaction.amount > 0 ? '+' : ''}₱{Math.abs(transaction.amount).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Success Modal */}
      {showSuccessModal && (
        <div className="modal-overlay" onClick={() => setShowSuccessModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">✓</div>
            <h3 className="modal-title">Request Submitted</h3>
            <p className="modal-message">Your loan request has been submitted successfully.</p>
            <button className="modal-btn" onClick={() => setShowSuccessModal(false)}>OK</button>
          </div>
        </div>
      )}
    </div>
  );
}