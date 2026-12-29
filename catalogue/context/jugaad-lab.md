---
project_id: jugaad-lab
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: e0c714e6a3caf6098b2b35239f2ea33eab3853e1e9ffb2963703f69a35824873
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (JUGAAD LAB, id=jugaad-lab, v1.0.0).
Problem: Student builders struggle to go from a constrained hardware problem statement to verified components, safe wiring, and working firmware.
Risk class: CRITICAL. Safety mandate: Mandatory human safety review for physical, electrical, thermal, and high-voltage systems before assembly.
Modules: constraint-spec, bom-planner, schematic-gen, firmware-templates, safety-review.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: JUGAAD LAB (`jugaad-lab`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `CRITICAL`
**Safety Mandate:** Mandatory human safety review for all physical, electrical, thermal, battery, chemical, and mains/high-voltage systems before assembly or energisation.

## 1. Identity
- Project ID: `jugaad-lab` (Registry #17) | Category: Hardware & Embedded Engineering | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Student builders and makers often struggle to translate a constrained real-world engineering problem into verified compatible components, safe wiring diagrams, compilable Arduino/ESP32 firmware, and testable simulations.

## 3. Target Users & Use Cases
- Engineering students, campus maker clubs, open-hardware contributors, and prototyping educators.
- Use cases: define problem & constraints (budget, power, sensors, environment) → generate validated Bill of Materials (BOM) → check voltage/pinout/current compatibility → draft schematic + Arduino/ESP32 firmware → run Wokwi/simulation checks → mandatory safety review checklist before physical build.

## 4. Functional & Non-Functional Requirements
- **FR1:** Structured constraint schema capturing power budget, supply voltage (`3.3V` / `5V` / mains-prohibited flag), sensors/actuators, MCU target (`Arduino Uno`, `ESP32`), cost ceiling, and operating environment.
- **FR2:** Deterministic BOM validator enforcing voltage-level matching, pinout conflict checks, current-draw limits, and pull-up/resistor requirements.
- **FR3:** Generate machine-readable wiring netlists/diagrams and compilable Arduino/ESP32 starter firmware templates.
- **FR4:** Integrate simulation-first verification (e.g., Wokwi JSON configs / mock sensor harnesses) before recommending hardware assembly.
- **FR5:** **Hard Safety Gate:** Automatically block and require qualified human safety review whenever a design mentions mains AC (`> 24V AC` / `> 48V DC`), LiPo/lithium charging, heaters, high-current motors, structural loads, pressure, or medical/life-safety use.
- **NFR1:** Never fabricate component ratings, datasheet limits, or Indian market prices — cite verified part datasheets or mark values *"unverified"*.

## 5. Proposed Architecture & Modules
`constraint-spec` → `bom-planner` → `schematic-gen` → `firmware-templates` → `safety-review`

## 6. Data Requirements & Governance
- Component catalog sourced strictly from manufacturer datasheets and open-hardware libraries with explicit source URLs and revision dates.
- Track open-hardware licence attribution (OSHWA/CC-BY-SA/MIT) for reused footprints or schematics.

## 7. Technology Stack
Python, JSON constraint/BOM schemas, Arduino/ESP32 C++ templates, Wokwi/simulation manifests, mandatory safety-checklist engine.

## 8. AI/ML & Evaluation Metrics
- Metrics: `BOM constraint validity`, `Pinout conflict rate`, `Simulation pass rate`, **hazard-gate recall** (100% on mains/LiPo/thermal test fixtures).

## 9. Security & Privacy
- Hard-coded safety blocker (never overridable by AI), firmware security defaults (no hardcoded Wi-Fi secrets, safe watchdog/bounds checks), static check for dangerous patterns.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `notebooks/`, `configs/`, `docs/`, `scripts/`, `data/` (verified component specs & simulation fixtures).

## 11. Development Roadmap & Milestones
- **M1:** Constraint schema + deterministic voltage/pinout/current BOM validator + hard hazard gate.
- **M2:** Schematic netlist generator + Arduino/ESP32 firmware templates.
- **M3:** Simulation harness (Wokwi-compatible manifests) + mandatory physical safety review workflow.

## 12. Testing Requirements
Unit tests for 3.3V/5V mismatch & pinout conflict detection, adversarial hazard-gate tests (mains/battery/heater triggers), firmware compile checks, BOM datasheet provenance checks.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, **mandatory CRITICAL physical/electrical safety reviewer appointment**, and Gate 0 closure.
