import React, { useState } from "react";
import "./Marketplace.css";

const fishData = [
  {
    name: "Mackerel",
    price: "₱220",
    subtitle: "120AED / 1kg",
    img: "/mackerel.jpg",
    description: "Fresh mackerel, just hauled in this morning. These were caught not far from shore, clean waters, no chemicals.",
    delivery: "Free"
  },
  {
    name: "Red Snapper",
    price: "₱220",
    subtitle: "150AED / 1kg",
    img: "Red_Snapper.jpg",
    description: "Premium red snapper, freshly caught from deep waters. Perfect for grilling or steaming with excellent texture and flavor.",
    delivery: "Free"
  },
  {
    name: "Parrot Fish",
    price: "₱220",
    subtitle: "400AED / 1kg",
    img: "parrotfish.avif",
    description: "Colorful parrot fish with sweet, delicate meat. Sustainably caught and perfect for traditional Filipino dishes.",
    delivery: "Free"
  },
  {
    name: "Pomfret",
    price: "₱220",
    subtitle: "250AED / 1kg",
    img: "Golden-Pomfret-scaled.jpeg.webp",
    description: "Golden pomfret with tender, flaky meat. Ideal for steaming or pan-frying, caught fresh from local waters.",
    delivery: "Free"
  }
];

export default function Marketplace() {
  const [selectedFish, setSelectedFish] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [cartCount, setCartCount] = useState(0);
  const [showCart, setShowCart] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [showSellForm, setShowSellForm] = useState(false);
  const [showListingModal, setShowListingModal] = useState(false); // New state for listing success
  const [cartItems, setCartItems] = useState([]);
  const [selectedPayment, setSelectedPayment] = useState('visa');
  
  // Sell form states
  const [sellFormData, setSellFormData] = useState({
    fishName: '',
    description: '',
    pricePerKg: '',
    image: null
  });

  const addToCart = () => {
    const existingItem = cartItems.find(item => item.name === selectedFish.name);
    
    if (existingItem) {
      setCartItems(cartItems.map(item =>
        item.name === selectedFish.name
          ? { ...item, quantity: item.quantity + quantity }
          : item
      ));
    } else {
      setCartItems([...cartItems, { ...selectedFish, quantity }]);
    }
    
    setCartCount(cartCount + quantity);
    setQuantity(1);
  };

  const updateCartItemQuantity = (itemName, newQuantity) => {
    if (newQuantity === 0) {
      const item = cartItems.find(item => item.name === itemName);
      setCartItems(cartItems.filter(item => item.name !== itemName));
      setCartCount(cartCount - item.quantity);
    } else {
      const oldQuantity = cartItems.find(item => item.name === itemName).quantity;
      setCartItems(cartItems.map(item =>
        item.name === itemName
          ? { ...item, quantity: newQuantity }
          : item
      ));
      setCartCount(cartCount - oldQuantity + newQuantity);
    }
  };

  const calculateTotal = () => {
    return cartItems.reduce((total, item) => {
      const price = parseInt(item.price.replace('₱', ''));
      return total + (price * item.quantity);
    }, 0);
  };

  const proceedToPayment = () => {
    setShowCart(false);
    setShowPayment(true);
  };

  const placeOrder = () => {
    setShowSuccessModal(true);
  };

  const closeSuccessModal = () => {
    setShowSuccessModal(false);
    setShowPayment(false);
    setCartItems([]);
    setCartCount(0);
    setSelectedFish(null);
    setQuantity(1);
  };

  const handleSellFormChange = (field, value) => {
    setSellFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleImageUpload = (event) => {
    const file = event.target.files[0];
    if (file) {
      setSellFormData(prev => ({
        ...prev,
        image: file
      }));
    }
  };

  const submitSellForm = () => {
    // Here you would typically send the data to your backend
    console.log('Sell form submitted:', sellFormData);
    
    // Reset form and show success modal
    setSellFormData({
      fishName: '',
      description: '',
      pricePerKg: '',
      image: null
    });
    
    // Show listing success modal instead of alert
    setShowListingModal(true);
  };

  const closeListingModal = () => {
    setShowListingModal(false);
    setShowSellForm(false);
  };

  // Sell Form Page
  if (showSellForm) {
    return (
      <div className="sell-form-container">
        {showListingModal && (
          <div className="success-modal-overlay" onClick={closeListingModal}>
            <div className="success-modal" onClick={e => e.stopPropagation()}>
              <div className="success-icon">
                <svg width="48" height="48" fill="none" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" fill="#4CAF50"/>
                  <path d="m9 12 2 2 4-4" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <h3 className="success-title">Listing Posted</h3>
            </div>
          </div>
        )}

        <div className="sell-form-header">
          <button 
            className="sell-form-back-btn" 
            onClick={() => {
              console.log('Back button clicked'); // Debug log
              setShowSellForm(false);
            }}
            style={{ zIndex: 1001 }} // Ensure it's above other elements
          >
            <svg width="24" height="24" fill="none" stroke="#222" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
          </button>
          <h2 className="sell-form-title">Sell Fish</h2>
          <div></div>
        </div>

        <div className="sell-form-content">
          <div className="sell-form-field">
            <label className="sell-form-label">Name of Fish</label>
            <input
              type="text"
              className="sell-form-input"
              placeholder="Enter fish name"
              value={sellFormData.fishName}
              onChange={(e) => handleSellFormChange('fishName', e.target.value)}
            />
          </div>

          <div className="sell-form-field">
            <label className="sell-form-label">Description of Fish</label>
            <textarea
              className="sell-form-textarea"
              placeholder="Describe your fish - freshness, catch location, etc."
              value={sellFormData.description}
              onChange={(e) => handleSellFormChange('description', e.target.value)}
              rows={4}
            />
          </div>

          <div className="sell-form-field">
            <label className="sell-form-label">Price per kg (₱)</label>
            <input
              type="number"
              className="sell-form-input"
              placeholder="Enter price per kilogram"
              value={sellFormData.pricePerKg}
              onChange={(e) => handleSellFormChange('pricePerKg', e.target.value)}
            />
          </div>

          <div className="sell-form-field">
            <label className="sell-form-label">Fish Image</label>
            <div className="sell-form-image-upload">
              <input
                type="file"
                id="fish-image"
                className="sell-form-file-input"
                accept="image/*"
                onChange={handleImageUpload}
              />
              <label htmlFor="fish-image" className="sell-form-file-label">
                <svg width="24" height="24" fill="none" stroke="#6c4cff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                  <circle cx="8.5" cy="8.5" r="1.5"/>
                  <polyline points="21,15 16,10 5,21"/>
                </svg>
                {sellFormData.image ? sellFormData.image.name : 'Upload fish image'}
              </label>
            </div>
          </div>
        </div>

        <div className="sell-form-footer">
          <button 
            className="sell-form-submit-btn"
            onClick={submitSellForm}
            disabled={!sellFormData.fishName || !sellFormData.description || !sellFormData.pricePerKg}
          >
            List Fish for Sale
          </button>
        </div>
      </div>
    );
  }

  // Payment Page
  if (showPayment) {
    return (
      <div className="payment-container">
        {showSuccessModal && (
          <div className="success-modal-overlay" onClick={closeSuccessModal}>
            <div className="success-modal" onClick={e => e.stopPropagation()}>
              <div className="success-icon">
                <svg width="48" height="48" fill="none" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" fill="#4CAF50"/>
                  <path d="m9 12 2 2 4-4" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <h3 className="success-title">Payment Successful</h3>
            </div>
          </div>
        )}

        <div className="payment-header">
          <button className="payment-back-btn" onClick={() => { setShowPayment(false); setShowCart(true); }}>
            <svg width="24" height="24" fill="none" stroke="#222" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
          </button>
          <h2 className="payment-title">Payment</h2>
          <div></div>
        </div>

        <div className="payment-methods">
          <div 
            className={`payment-method ${selectedPayment === 'visa' ? 'selected' : ''}`}
            onClick={() => setSelectedPayment('visa')}
          >
            <div className="payment-method-info">
              <div className="visa-logo">VISA</div>
              <span className="card-number">*********2109</span>
            </div>
          </div>

          <div 
            className={`payment-method ${selectedPayment === 'paypal' ? 'selected' : ''}`}
            onClick={() => setSelectedPayment('paypal')}
          >
            <div className="payment-method-info">
              <div className="paypal-logo">
                <span className="paypal-pay">Pay</span><span className="paypal-pal">Pal</span>
              </div>
              <span className="card-number">*********2109</span>
            </div>
          </div>

          <div 
            className={`payment-method ${selectedPayment === 'mastercard' ? 'selected' : ''}`}
            onClick={() => setSelectedPayment('mastercard')}
          >
            <div className="payment-method-info">
              <div className="mastercard-logo">
                <div className="mc-circle mc-red"></div>
                <div className="mc-circle mc-yellow"></div>
              </div>
              <span className="card-number">*********2109</span>
            </div>
          </div>
        </div>

        <div className="payment-summary">
          <div className="payment-summary-row">
            <span>Sub Total</span>
            <span>₱{calculateTotal()}</span>
          </div>
          <div className="payment-summary-row">
            <span>Delivery Charges</span>
            <span>Free</span>
          </div>
          <div className="payment-summary-total">
            <span>Total</span>
            <span>₱{calculateTotal()}</span>
          </div>
          <button className="place-order-btn" onClick={placeOrder}>Place Order</button>
        </div>
      </div>
    );
  }

  // Cart Modal
  if (showCart) {
    return (
      <div className="cart-modal">
        <div className="cart-header">
          <h2 className="cart-title">My Cart</h2>
          <button className="cart-close-btn" onClick={() => setShowCart(false)}>
            <svg width="24" height="24" fill="none" stroke="#222" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        
        <div className="cart-items">
          {cartItems.map((item) => (
            <div key={item.name} className="cart-item">
              <img src={item.img} alt={item.name} className="cart-item-img" />
              <div className="cart-item-details">
                <div className="cart-item-name">{item.name}</div>
                <div className="cart-item-subtitle">{item.subtitle}</div>
                <div className="cart-item-delivery">
                  <span className="cart-delivery-icon">🚚</span>
                  <span>Free</span>
                </div>
                <div className="cart-item-controls">
                  <button 
                    className="cart-qty-btn"
                    onClick={() => updateCartItemQuantity(item.name, item.quantity - 1)}
                  >
                    −
                  </button>
                  <span className="cart-qty">{item.quantity}</span>
                  <button 
                    className="cart-qty-btn"
                    onClick={() => updateCartItemQuantity(item.name, item.quantity + 1)}
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="cart-item-price">{item.price}</div>
              <button 
                className="cart-remove-btn"
                onClick={() => updateCartItemQuantity(item.name, 0)}
              >
                <svg width="20" height="20" fill="none" stroke="#ccc" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
          ))}
          {cartItems.length === 0 && (
            <div style={{textAlign: 'center', color: '#888', marginTop: '50px'}}>
              Your cart is empty
            </div>
          )}
        </div>

        <div className="cart-summary">
          <div className="cart-summary-row">
            <span>Sub Total</span>
            <span>₱{calculateTotal()}</span>
          </div>
          <div className="cart-summary-row">
            <span>Delivery Charges</span>
            <span>Free</span>
          </div>
          <div className="cart-summary-total">
            <span>Total</span>
            <span>₱{calculateTotal()}</span>
          </div>
          <button 
            className="cart-checkout-btn" 
            onClick={proceedToPayment}
            disabled={cartItems.length === 0}
            style={{
              opacity: cartItems.length === 0 ? 0.5 : 1,
              cursor: cartItems.length === 0 ? 'not-allowed' : 'pointer'
            }}
          >
            Proceed to Payment
          </button>
        </div>
      </div>
    );
  }

  // Detail view for any selected fish
  if (selectedFish) {
    return (
      <div className="fish-detail-container">
        <div className="fish-detail-header">
          <button className="fish-detail-back" onClick={() => setSelectedFish(null)}>
            <svg width="28" height="28" fill="none" stroke="#222" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <button className="fish-detail-cart" onClick={() => setShowCart(true)}>
            <svg width="28" height="28" fill="none" stroke="#222" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/>
              <line x1="3" y1="6" x2="21" y2="6"/>
              <path d="m16 10a4 4 0 01-8 0"/>
            </svg>
            {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
          </button>
        </div>
        <img src={selectedFish.img} alt={selectedFish.name} className="fish-detail-img" />
        <div className="fish-detail-card">
          <div className="fish-detail-name">{selectedFish.name}</div>
          <div className="fish-detail-desc">{selectedFish.description}</div>
          <div className="fish-detail-row">
            <span className="fish-detail-icon" role="img" aria-label="weight">📦</span>
            <span>{selectedFish.subtitle}</span>
          </div>
          <div className="fish-detail-row">
            <span className="fish-detail-icon" role="img" aria-label="delivery">🚚</span>
            <span>{selectedFish.delivery}</span>
          </div>
          <div className="fish-detail-purchase-row">
            <button className="fish-detail-qty-btn" onClick={() => setQuantity(Math.max(1, quantity - 1))}>−</button>
            <span className="fish-detail-qty">{quantity}</span>
            <button className="fish-detail-qty-btn" onClick={() => setQuantity(quantity + 1)}>+</button>
            <span className="fish-detail-price">{selectedFish.price}</span>
          </div>
          <button className="fish-detail-cart-btn" onClick={addToCart}>Add to Cart</button>
        </div>
      </div>
    );
  }

  // Main marketplace grid
  return (
    <div className="marketplace-container">
      <div className="market-header">
        <div className="market-welcome">Welcome</div>
      </div>
      <div className="market-search-row">
        <input className="market-search" placeholder="Search Fish" />
        <button className="market-filter-btn">
          <svg width="22" height="22" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><circle cx="4" cy="12" r="2"/><circle cx="12" cy="8" r="2"/><circle cx="20" cy="14" r="2"/></svg>
        </button>
      </div>
      <div className="market-section-title">Fresh Fish</div>
      <div className="market-grid">
        {fishData.map((fish) => (
          <div
            className="market-card"
            key={fish.name}
            onClick={() => setSelectedFish(fish)}
            style={{ cursor: "pointer" }}
          >
            <div className="market-card-img-wrap">
              <img src={fish.img} alt={fish.name} className="market-card-img" />
              <div className="market-card-price">{fish.price}</div>
            </div>
            <div className="market-card-name">{fish.name}</div>
            <div className="market-card-subtitle">{fish.subtitle}</div>
          </div>
        ))}
      </div>
      
      {/* Sell Fish Button */}
      <div className="sell-fish-section">
        <button className="sell-fish-btn" onClick={() => setShowSellForm(true)}>
          <svg width="24" height="24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="10"/>
            <line x1="12" y1="8" x2="12" y2="16"/>
            <line x1="8" y1="12" x2="16" y2="12"/>
          </svg>
          Sell Fishes
        </button>
      </div>
    </div>
  );
}