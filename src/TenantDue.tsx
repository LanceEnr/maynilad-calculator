import React, { useState } from "react";
import { calculateBill, describeSettings, type MayniladSettings } from "./maynilad";
import { EmptyState, Field, ReadingPair, Summary, num, peso, qty, stringFields, type LineItem } from "./shared";

export interface TenantInputs extends Record<string, string> {
  room1Previous: string;
  room1Current: string;
  room1Pax: string;
  room2Previous: string;
  room2Current: string;
  room2Pax: string;
  commonPrevious: string;
  commonCurrent: string;
  waterPrevious: string;
  waterCurrent: string;
  electricityRate: string;
  waterRateMode: string; // "maynilad" | "manual"
  manualWaterRate: string;
  internetCharge: string;
}

export const DEFAULT_TENANT: TenantInputs = {
  room1Previous: "",
  room1Current: "",
  room1Pax: "2",
  room2Previous: "",
  room2Current: "",
  room2Pax: "1",
  commonPrevious: "",
  commonCurrent: "",
  waterPrevious: "",
  waterCurrent: "",
  electricityRate: "13.17",
  waterRateMode: "maynilad",
  manualWaterRate: "32.125",
  internetCharge: "250",
};

/** Loads saved inputs; entries from the old one-room version become Room 1. */
export const normalizeTenant = (raw: unknown): TenantInputs => {
  const saved = { ...((raw ?? {}) as Record<string, unknown>) };
  if (saved.room1Previous === undefined && saved.roomPrevious !== undefined) {
    saved.room1Previous = saved.roomPrevious;
    saved.room1Current = saved.roomCurrent;
    const total = num(String(saved.totalPax ?? ""));
    const tenant = num(String(saved.tenantPax ?? ""));
    if (total !== null && tenant !== null && total >= tenant) {
      saved.room1Pax = String(tenant);
      saved.room2Pax = String(total - tenant);
    }
  }
  return stringFields(DEFAULT_TENANT)(saved);
};

const ROOMS = [
  { name: "Room 1", previous: "room1Previous", current: "room1Current", pax: "room1Pax" },
  { name: "Room 2", previous: "room2Previous", current: "room2Current", pax: "room2Pax" },
] as const;

interface Props {
  inputs: TenantInputs;
  setInputs: (inputs: TenantInputs) => void;
  mayniladSettings: MayniladSettings;
  onEditMaynilad: () => void;
}

const usage = (previous: string, current: string): number | null => {
  const p = num(previous);
  const c = num(current);
  return p !== null && c !== null && c >= p ? c - p : null;
};

/** Water rate per cu.m: Maynilad's bill for the whole meter ÷ cu.m used, or the manual rate. */
const waterRateFor = (inputs: TenantInputs, settings: MayniladSettings): number | null => {
  if (inputs.waterRateMode === "manual") return num(inputs.manualWaterRate);
  const waterUse = usage(inputs.waterPrevious, inputs.waterCurrent);
  if (!settings.businessArea || waterUse === null || !Number.isInteger(waterUse)) return null;
  if (waterUse === 0) return 0;
  const bill = calculateBill({ ...settings, consumption: waterUse });
  return bill ? bill.total / waterUse : null;
};

/** The whole water meter's cost for all pax (cu.m used × rate); Water Split's rent submeter. */
export const waterMeterTotal = (inputs: TenantInputs, settings: MayniladSettings): number | null => {
  const waterUse = usage(inputs.waterPrevious, inputs.waterCurrent);
  const rate = waterRateFor(inputs, settings);
  return waterUse === null || rate === null ? null : waterUse * rate;
};

const TenantDue: React.FC<Props> = ({ inputs, setInputs, mayniladSettings, onEditMaynilad }) => {
  const [copied, setCopied] = useState<string | null>(null);
  const set = (key: keyof TenantInputs) => (value: string) =>
    setInputs({ ...inputs, [key]: value });

  const commonUse = usage(inputs.commonPrevious, inputs.commonCurrent);
  const waterUse = usage(inputs.waterPrevious, inputs.waterCurrent);
  const elecRate = num(inputs.electricityRate);
  const roomPax = ROOMS.map((room) => num(inputs[room.pax]));
  const paxOk = roomPax.every((n) => n !== null && n >= 0);
  const totalPax = paxOk ? roomPax.reduce<number>((sum, n) => sum + (n ?? 0), 0) : null;
  const internet = num(inputs.internetCharge);
  const auto = inputs.waterRateMode !== "manual";

  // Water rate per cu.m: Maynilad's bill for the whole meter ÷ cu.m used.
  let waterRate: number | null = null;
  let waterRateNote: React.ReactNode = null;
  if (auto) {
    if (!mayniladSettings.businessArea) {
      waterRateNote = (
        <>
          Set your business area in{" "}
          <button type="button" className="btn btn-link p-0 align-baseline" onClick={onEditMaynilad}>
            Maynilad Bill
          </button>{" "}
          first.
        </>
      );
    } else if (waterUse === null) {
      waterRateNote = "Enter the water meter readings above.";
    } else if (!Number.isInteger(waterUse)) {
      waterRateNote = "Maynilad bills whole cu.m; use whole-number water readings.";
    } else if (waterUse === 0) {
      waterRate = 0;
      waterRateNote = "No water used this month.";
    } else {
      const bill = calculateBill({ ...mayniladSettings, consumption: waterUse });
      if (bill) {
        waterRate = bill.total / waterUse;
        waterRateNote = (
          <>
            Maynilad bill for {qty(waterUse)} cu.m is {peso(bill.total)}.{" "}
            <span className="text-body-tertiary">
              {describeSettings(mayniladSettings)} ·{" "}
              <button type="button" className="btn btn-link p-0 align-baseline" onClick={onEditMaynilad}>
                change
              </button>
            </span>
          </>
        );
      }
    }
  } else {
    waterRate = num(inputs.manualWaterRate);
  }

  // Costs shared by everyone; without these no room can be billed.
  const missing: string[] = [];
  if (commonUse === null) missing.push("common area readings");
  if (waterUse === null) missing.push("water readings");
  if (elecRate === null) missing.push("electricity rate");
  if (waterRate === null && waterUse !== null) missing.push("water rate");
  if (!totalPax) missing.push("number of people");
  if (internet === null) missing.push("internet charge");

  const bills = ROOMS.map((room, i) => {
    const pax = roomPax[i];
    const roomUse = usage(inputs[room.previous], inputs[room.current]);
    const vacant = pax === 0 && inputs[room.current].trim() === "";
    let items: LineItem[] | null = null;
    if (
      !vacant && !missing.length &&
      roomUse !== null && commonUse !== null && waterUse !== null &&
      elecRate !== null && waterRate !== null && totalPax && pax !== null && internet !== null
    ) {
      const share = pax / totalPax;
      const of = `${qty(pax)} of ${qty(totalPax)} people`;
      items = [
        { label: "Room electricity", detail: `${qty(roomUse)} kWh × ${peso(elecRate)}`, amount: roomUse * elecRate },
        { label: "Common area electricity", detail: `${qty(commonUse)} kWh × ${peso(elecRate)} · ${of}`, amount: commonUse * elecRate * share },
        { label: "Water", detail: `${qty(waterUse)} cu.m × ${peso(waterRate)} · ${of}`, amount: waterUse * waterRate * share },
        { label: "Internet", detail: `${qty(pax)} × ${peso(internet)}`, amount: pax * internet },
      ];
    }
    const needed = roomUse === null ? [`${room.name} electricity readings`, ...missing] : missing;
    return { name: room.name, vacant, items, needed, total: items?.reduce((sum, item) => sum + item.amount, 0) ?? 0 };
  });

  const copySummary = async (name: string, items: LineItem[], total: number) => {
    const lines = [
      `${name} monthly due`,
      ...items.map((i) => `${i.label}: ${peso(i.amount)} (${i.detail})`),
      `Total: ${peso(total)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(name);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // Clipboard can be blocked; nothing else to do.
    }
  };

  const startNextMonth = () => {
    if (!window.confirm("Move this month's current readings to Previous and clear Current?")) return;
    // A meter with no current reading keeps its previous one.
    const next = (previous: string, current: string) => (current.trim() === "" ? previous : current);
    setInputs({
      ...inputs,
      room1Previous: next(inputs.room1Previous, inputs.room1Current),
      room1Current: "",
      room2Previous: next(inputs.room2Previous, inputs.room2Current),
      room2Current: "",
      commonPrevious: next(inputs.commonPrevious, inputs.commonCurrent),
      commonCurrent: "",
      waterPrevious: next(inputs.waterPrevious, inputs.waterCurrent),
      waterCurrent: "",
    });
  };

  return (
    <>
      {ROOMS.map((room) => (
        <React.Fragment key={room.name}>
          <h2 className="section-title">{room.name}</h2>
          <ReadingPair
            label={`${room.name} electricity submeter`}
            unit="kWh"
            previous={inputs[room.previous]}
            current={inputs[room.current]}
            onPrevious={set(room.previous)}
            onCurrent={set(room.current)}
          />
          <Field
            label={`${room.name} pax`}
            value={inputs[room.pax]}
            onChange={set(room.pax)}
            suffix="people"
            inputMode="numeric"
          />
        </React.Fragment>
      ))}

      <h2 className="section-title">
        Shared by everyone{totalPax ? ` (${qty(totalPax)} pax)` : ""}
      </h2>
      <ReadingPair
        label="Common area electricity submeter"
        unit="kWh"
        previous={inputs.commonPrevious}
        current={inputs.commonCurrent}
        onPrevious={set("commonPrevious")}
        onCurrent={set("commonCurrent")}
      />
      <ReadingPair
        label="Water meter"
        unit="cu.m"
        previous={inputs.waterPrevious}
        current={inputs.waterCurrent}
        onPrevious={set("waterPrevious")}
        onCurrent={set("waterCurrent")}
      />

      <h2 className="section-title">Rates</h2>
      <Field
        label="Electricity rate"
        value={inputs.electricityRate}
        onChange={set("electricityRate")}
        prefix="₱"
        suffix="/ kWh"
      />

      <div className="mb-3">
        <div className="d-flex justify-content-between align-items-center mb-2">
          <span className="form-label mb-0">Water rate</span>
          <div className="btn-group btn-group-sm" role="group" aria-label="Water rate source">
            <button
              type="button"
              className={`btn ${auto ? "btn-primary" : "btn-outline-primary"}`}
              aria-pressed={auto}
              onClick={() => set("waterRateMode")("maynilad")}
            >
              From Maynilad
            </button>
            <button
              type="button"
              className={`btn ${!auto ? "btn-primary" : "btn-outline-primary"}`}
              aria-pressed={!auto}
              onClick={() => set("waterRateMode")("manual")}
            >
              Manual
            </button>
          </div>
        </div>
        {auto ? (
          <>
            <div className="input-group">
              <span className="input-group-text">₱</span>
              <output className="form-control bg-body-tertiary">
                {waterRate !== null ? qty(waterRate, 4) : "—"}
              </output>
              <span className="input-group-text">/ cu.m</span>
            </div>
            <div className="form-text">{waterRateNote}</div>
          </>
        ) : (
          <div className="input-group">
            <span className="input-group-text">₱</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Water rate per cu.m"
              className="form-control"
              value={inputs.manualWaterRate}
              onChange={(e) => set("manualWaterRate")(e.target.value)}
            />
            <span className="input-group-text">/ cu.m</span>
          </div>
        )}
      </div>

      <Field
        label="Internet charge"
        value={inputs.internetCharge}
        onChange={set("internetCharge")}
        prefix="₱"
        suffix="/ head"
      />

      <h2 className="section-title">Amount due</h2>
      {bills.map((bill) => (
        <div key={bill.name} className="mb-4">
          <h3 className="room-title">{bill.name}</h3>
          {bill.items ? (
            <Summary items={bill.items} totalLabel="Total due" total={bill.total} highlightTotal>
              <button
                type="button"
                className="btn btn-outline-primary btn-sm w-100 mt-3"
                onClick={() => copySummary(bill.name, bill.items ?? [], bill.total)}
              >
                {copied === bill.name ? "Copied" : `Copy ${bill.name} summary`}
              </button>
            </Summary>
          ) : (
            <EmptyState>
              {bill.vacant ? "Vacant (0 pax), nothing due." : `Still needed: ${bill.needed.join(", ")}.`}
            </EmptyState>
          )}
        </div>
      ))}
      <button type="button" className="btn btn-outline-secondary btn-sm w-100" onClick={startNextMonth}>
        Start next month
      </button>
    </>
  );
};

export default TenantDue;
