import React from "react";
import {
    Home,
    FileText,
    Landmark,
    User,
    MapPin,
} from "lucide-react";

function NavBar({ activeTab, setActiveTab }) {
    const tabs = [
        { key: "market", icon: <Home size={24} /> },
        { key: "report", icon: <FileText size={24} /> },
        { key: "finance", icon: <Landmark size={24} /> },
        { key: "profile", icon: <User size={24} /> },
        { key: "fishing", icon: <MapPin size={24} /> },
    ];
    if (activeTab === "fishing") {
        const marketTab = tabs.find((t) => t.key === "market");
        return (
            <div className="floating-button-container">
                <button
                key={marketTab.key}
                className="floating-button"
                onClick={() => setActiveTab(marketTab.key)}
                >
                    {marketTab.icon}
                </button>
            </div>
        );
    }

    return (
        <nav className="tab-bar">
            {tabs.map(({ key, icon }) => (
                <button
                key={key}
                className={`tab ${activeTab === key ? "active" : ""}`}
                onClick={() => setActiveTab(key)}
                >
                    {icon}
                </button>
            ))}
        </nav>
    );
}

export default NavBar;
