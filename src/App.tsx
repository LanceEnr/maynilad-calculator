import React, { useState } from "react";
import "bootstrap/dist/css/bootstrap.min.css";
import "./index.css";
import MayniladBill from "./MayniladBill";
import TenantDue, { DEFAULT_TENANT, normalizeTenant, waterMeterTotal } from "./TenantDue";
import WaterSplit, { DEFAULT_SPLIT } from "./WaterSplit";
import { DEFAULT_SETTINGS, normalizeSettings } from "./maynilad";
import { num, stringFields, useStoredState } from "./shared";

type Tab = "tenant" | "split" | "maynilad";

const TABS: { key: Tab; label: string; title: string; subtitle: string }[] = [
  { key: "tenant", label: "Tenant Due", title: "Monthly tenant due", subtitle: "Electricity, water and internet for each room." },
  { key: "split", label: "Water Split", title: "Water bill split", subtitle: "Share the Maynilad bill per head between floors." },
  { key: "maynilad", label: "Maynilad Bill", title: "Maynilad bill", subtitle: "Estimate a bill without visiting Maynilad's site." },
];

const App: React.FC = () => {
  const [tab, setTab] = useStoredState<Tab>("rental.tab", "tenant", (raw) =>
    TABS.some((t) => t.key === raw) ? (raw as Tab) : "tenant",
  );
  const [settings, setSettings] = useStoredState("maynilad-bill-settings", DEFAULT_SETTINGS, normalizeSettings);
  const [tenant, setTenant] = useStoredState("rental.tenant", DEFAULT_TENANT, normalizeTenant);
  const [split, setSplit] = useStoredState("rental.split", DEFAULT_SPLIT, stringFields(DEFAULT_SPLIT));
  // Consumption follows the Tenant Due water meter unless typed over.
  const [consumptionOverride, setConsumptionOverride] = useState<string | null>(null);
  const waterPrev = num(tenant.waterPrevious);
  const waterCur = num(tenant.waterCurrent);
  const tenantWaterUse =
    waterPrev !== null && waterCur !== null && waterCur >= waterPrev ? waterCur - waterPrev : null;
  const consumption = consumptionOverride ?? (tenantWaterUse !== null ? String(tenantWaterUse) : "");
  const consumptionHint =
    tenantWaterUse === null ? (
      "Fills in from the Tenant Due water meter once both readings are entered."
    ) : consumptionOverride === null ? (
      `From the Tenant Due water meter (${tenant.waterPrevious} → ${tenant.waterCurrent}).`
    ) : (
      <>
        Typed in.{" "}
        <button
          type="button"
          className="btn btn-link p-0 align-baseline"
          onClick={() => setConsumptionOverride(null)}
        >
          Use the Tenant Due water meter ({tenantWaterUse} cu.m)
        </button>
      </>
    );

  const active = TABS.find((t) => t.key === tab) ?? TABS[0];

  return (
    <div className="app">
      <nav className="tabs" aria-label="Calculators">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`tab ${tab === t.key ? "active" : ""}`}
            aria-current={tab === t.key ? "page" : undefined}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <main className="panel">
        <header className="mb-4">
          <h1 className="panel-title">{active.title}</h1>
          <p className="panel-subtitle">{active.subtitle}</p>
        </header>
        {tab === "tenant" && (
          <TenantDue
            inputs={tenant}
            setInputs={setTenant}
            mayniladSettings={settings}
            onEditMaynilad={() => setTab("maynilad")}
          />
        )}
        {tab === "split" && (
          <WaterSplit
            inputs={split}
            setInputs={setSplit}
            tenantWater={waterMeterTotal(tenant, settings)}
            onOpenTenant={() => setTab("tenant")}
          />
        )}
        {tab === "maynilad" && (
          <MayniladBill
            settings={settings}
            setSettings={setSettings}
            consumption={consumption}
            setConsumption={setConsumptionOverride}
            consumptionHint={consumptionHint}
          />
        )}
      </main>

      <p className="fine-print text-center">Entries are saved on this device.</p>
    </div>
  );
};

export default App;
