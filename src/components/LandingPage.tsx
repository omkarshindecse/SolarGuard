import React, { useState } from 'react';
import {
  ArrowRight,
  BatteryCharging,
  BellRing,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Radio,
  ShieldCheck,
  Sprout,
  Sun,
} from 'lucide-react';
import { HardwareWorkflow } from './HardwareWorkflow';
import { PWAInstallButton } from './PWAInstallButton';
import {
  handleStaticFallbackRequest,
  isStaticFallbackMode,
  setStaticFallbackMode,
} from '../utils/localFallbackApi';

interface LandingPageProps {
  onNavigateAuth: (mode: 'login' | 'register') => void;
}

const HARDWARE_ITEMS = [
  { num: '01', name: 'Solar Panel', spec: '18V Monocrystalline PV', desc: 'Harvests clean solar energy directly in remote fields without grid power.' },
  { num: '02', name: 'Solar Charge Controller', spec: 'PWM Voltage Guard', desc: 'Regulates charging current and protects the battery from overcharge or deep drain.' },
  { num: '03', name: 'Rechargeable Battery', spec: '12V 7Ah Storage', desc: 'Delivers continuous reserve power for nighttime and cloudy-day protection.' },
  { num: '04', name: 'DC Voltage Regulator', spec: '5V Regulated Rail', desc: 'Stabilizes DC power safely for the Arduino Uno and PIR sensor electronics.' },
  { num: '05', name: 'Arduino Uno', spec: 'ATmega328P MCU', desc: 'Processes sensor trigger signals and coordinates LED and buzzer warning timing.' },
  { num: '06', name: 'PIR Motion Sensor', spec: 'Passive Infrared 120°', desc: 'Detects body-heat motion from birds and small animals entering crop rows.' },
  { num: '07', name: 'Flashing LED', spec: 'High-Visibility Amber Strobe', desc: 'Emits sharp visual flashes to deter birds during dawn, dusk, and night.' },
  { num: '08', name: 'Piezo Buzzer', spec: 'Acoustic Deterrent Horn', desc: 'Produces audible warning bursts whenever PIR motion is triggered.' },
  { num: '09', name: 'Wiring & Resistors', spec: 'Signal Conditioning', desc: 'Current-limiting resistors, terminal connectors, and shielded sensor cabling.' },
  { num: '10', name: 'Mounting Frame & Enclosure', spec: 'IP65 Weatherproof Mast', desc: 'Protects electronics against field dust, heat, and monsoon rain.' },
];

const FAQS = [
  {
    q: 'Does SolarGuard connect to physical Arduino hardware right now?',
    a: 'This edition operates in Simulation Mode for software monitoring, demonstrations, and academic evaluation. Every sensor reading, motion event, LED/buzzer state, and solar battery metric is clearly labeled as simulated and stored in a structured relational database ready for future IoT hardware integration.',
  },
  {
    q: 'Why use solar energy instead of mains electricity?',
    a: 'Agricultural fields are often located far from reliable electrical lines. A solar panel paired with a charge controller and 12V battery keeps the crop protection node autonomous day and night.',
  },
  {
    q: 'How does the PIR motion sensor deter birds and small animals harmlessly?',
    a: 'Passive Infrared (PIR) sensors detect sudden thermal movement near crop perimeters. When triggered, the Arduino Uno activates a flashing LED and buzzer warning without using physical traps or chemicals.',
  },
  {
    q: 'Can farmers monitor multiple fields and generate reports?',
    a: 'Yes. Farmers can register multiple farms, assign SolarGuard units, monitor live simulated telemetry, manage alerts, view analytics charts, and export printable PDF or CSV reports.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigateAuth }) => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contactForm, setContactForm] = useState({
    fullName: '',
    email: '',
    subject: '',
    message: '',
  });
  const [contactStatus, setContactStatus] = useState<{
    type: 'idle' | 'submitting' | 'success' | 'error';
    text?: string;
  }>({ type: 'idle' });

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactStatus({ type: 'submitting' });
    try {
      let data: { ok?: boolean; error?: string; message?: string };
      let ok = true;
      if (isStaticFallbackMode()) {
        const fb = await handleStaticFallbackRequest('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(contactForm),
        });
        ok = fb.ok;
        data = fb.body as { ok?: boolean; error?: string; message?: string };
      } else {
        const res = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(contactForm),
        });
        const contentType = res.headers.get('content-type') || '';
        if ((res.status === 404 || res.status === 405) && !contentType.includes('application/json')) {
          setStaticFallbackMode(true);
          const fb = await handleStaticFallbackRequest('/api/contact', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(contactForm),
          });
          ok = fb.ok;
          data = fb.body as { ok?: boolean; error?: string; message?: string };
        } else {
          ok = res.ok;
          data = contentType.includes('application/json')
            ? ((await res.json()) as { ok?: boolean; error?: string; message?: string })
            : { error: `Submission failed (${res.status})` };
        }
      }
      if (!ok) throw new Error(data.error || 'Submission failed');
      setContactStatus({
        type: 'success',
        text: data.message || 'Your message has been sent.',
      });
      setContactForm({ fullName: '', email: '', subject: '', message: '' });
    } catch (err) {
      setContactStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send message.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAF7] dark:bg-[#0D1411] text-[#26332C] dark:text-[#EDF2EE]">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-neutral-200 dark:border-neutral-800 bg-[#F8FAF7]/95 dark:bg-[#0D1411]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-extrabold tracking-tight text-[#176B45] dark:text-[#6EE7B7] whitespace-nowrap shrink-0 font-display"
          >
            SolarGuard
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#758279] dark:text-[#9AA89F]">
            <a href="#about" className="hover:text-[#176B45] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              About
            </a>
            <a href="#workflow" className="hover:text-[#176B45] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#hardware" className="hover:text-[#176B45] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Hardware
            </a>
            <a href="#benefits" className="hover:text-[#176B45] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Benefits
            </a>
            <a href="#faq" className="hover:text-[#176B45] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="rounded-lg bg-[#176B45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#125537] transition-colors whitespace-nowrap shrink-0"
            >
              Login
            </button>
          </div>
        </div>
      </header>

      {/* 1. Hero Section */}
      <section id="top" className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#176B45] dark:text-[#6EE7B7] mb-3">
              Smart Solar-Powered Crop Protection Management System · Software Simulation Edition
            </p>
            <h1
              className="font-display font-extrabold tracking-tight text-[#26332C] dark:text-white leading-[1.1]"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
            >
              Protect Your Crops with Solar-Powered Smart Technology.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-[#758279] dark:text-[#9AA89F] leading-relaxed max-w-xl">
              An intelligent crop protection and monitoring platform combining renewable energy,
              motion detection and automated warning systems to support farmers in protecting their
              agricultural fields.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateAuth('register')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#176B45] px-5 py-3 text-sm font-semibold text-white hover:bg-[#125537] transition-colors whitespace-nowrap shrink-0"
              >
                Get Started
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#features"
                className="inline-flex items-center rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141E19] px-5 py-3 text-sm font-semibold text-[#26332C] dark:text-[#EDF2EE] hover:border-[#176B45] transition-colors whitespace-nowrap shrink-0"
              >
                Explore Features
              </a>
              <button
                type="button"
                onClick={() => onNavigateAuth('login')}
                className="inline-flex items-center rounded-lg px-4 py-3 text-sm font-semibold text-[#176B45] dark:text-[#6EE7B7] hover:underline whitespace-nowrap shrink-0"
              >
                Login
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[320px] rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-[#176B45]/10">
              <img
                src="/src/assets/images/hero_solarguard_field_1797093473583.jpg"
                alt="SolarGuard solar-powered crop protection pole unit in a green agricultural field"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-6 text-white">
                <p className="text-xs text-[#E7B84B] font-medium">
                  Autonomous Field Deterrence · Solar Panel + PIR Sensor + LED & Buzzer
                </p>
                <p className="text-sm mt-1 text-white/90">
                  Digital twin monitoring and simulation platform modeled directly on the 10-part
                  Solar Powered Crop Protection System.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2 & 3 & 4. About, Problem Identification, Project Objectives */}
      <section id="about" className="border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-6 space-y-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] mb-2">
                01. About SolarGuard
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#26332C] dark:text-white leading-tight">
                Digitalizing Off-Grid Crop Protection Without Changing the Core Hardware Concept.
              </h2>
            </div>
            <div className="lg:col-span-7 text-base text-[#758279] dark:text-[#9AA89F] leading-relaxed space-y-4">
              <p>
                Cultivated crops, orchards, and seedbeds face persistent losses from birds and small
                animals. Manual field guarding is labor-intensive, and remote agricultural plots
                frequently lack convenient mains electricity.
              </p>
              <p>
                SolarGuard models the complete Solar Powered Crop Protection System—solar energy
                generation, rechargeable battery storage, regulated power, PIR motion sensing,
                Arduino control logic, and flashing LED plus buzzer deterrence—inside a clean
                farmer and evaluator monitoring platform.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6 border-t border-neutral-200 dark:border-neutral-800">
            <div>
              <h3 className="text-lg font-bold text-[#26332C] dark:text-white mb-3">
                02. Problem Identification
              </h3>
              <ul className="space-y-2.5 text-sm text-[#758279] dark:text-[#9AA89F]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-num text-[#176B45] dark:text-[#6EE7B7] font-semibold">1.</span>
                  <span>Birds and small animals damage maturing fruits, grains, and seedlings during dawn and dusk.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-num text-[#176B45] dark:text-[#6EE7B7] font-semibold">2.</span>
                  <span>Continuous manual patrolling across multi-acre farms requires unsustainable time and effort.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-num text-[#176B45] dark:text-[#6EE7B7] font-semibold">3.</span>
                  <span>Remote fields lack grid electricity, making conventional wired alarms impractical.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-num text-[#176B45] dark:text-[#6EE7B7] font-semibold">4.</span>
                  <span>Hardware-only prototypes offer no historical logs, battery tracking, or farm-wide alerts.</span>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-lg font-bold text-[#26332C] dark:text-white mb-3">
                03. Project Objectives
              </h3>
              <ul className="space-y-2.5 text-sm text-[#758279] dark:text-[#9AA89F]">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#2E8B57] shrink-0 mt-0.5" />
                  <span>Digitally represent and simulate the Solar Panel → Battery → PIR → Arduino → LED/Buzzer workflow.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#2E8B57] shrink-0 mt-0.5" />
                  <span>Provide farmers with live simulated monitoring, alerts, and solar battery health tracking.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#2E8B57] shrink-0 mt-0.5" />
                  <span>Generate database-backed daily, weekly, and monthly analytics with PDF and CSV exports.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#2E8B57] shrink-0 mt-0.5" />
                  <span>Deliver a modular architecture ready for future physical IoT/Arduino telemetry integration.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 5. How the System Works (Interactive Workflow) */}
      <section id="workflow" className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
        <div className="mb-8 max-w-2xl">
          <p className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] mb-2">
            04. How the System Works
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#26332C] dark:text-white">
            From Sunlight Capture to Automated Deterrence.
          </h2>
        </div>
        <HardwareWorkflow />
      </section>

      {/* 6. Hardware Components */}
      <section id="hardware" className="border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center mb-12">
            <div className="lg:col-span-6">
              <p className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] mb-2">
                05. Hardware Architecture
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#26332C] dark:text-white">
                Ten Core Components of the SolarGuard Field Unit.
              </h2>
              <p className="mt-3 text-sm sm:text-base text-[#758279] dark:text-[#9AA89F] leading-relaxed">
                Every device registered in SolarGuard maps directly to the physical hardware bill of
                materials. In this software-only edition, sensor triggers and power states operate
                through our interactive simulation engine.
              </p>
            </div>
            <div className="lg:col-span-6">
              <div className="rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-[#F8FAF7] dark:bg-[#0D1411]">
                <img
                  src="/src/assets/images/hardware_solarguard_unit_1797093475720.jpg"
                  alt="Solar panel, charge controller, 12V battery, Arduino Uno, PIR sensor, flashing LED, and piezo buzzer"
                  referrerPolicy="no-referrer"
                  className="w-full h-64 sm:h-72 object-cover"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {HARDWARE_ITEMS.map((item) => (
              <div
                key={item.num}
                className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#F8FAF7] dark:bg-[#0D1411] p-4"
              >
                <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F] mb-2">
                  <span className="font-mono-num font-semibold text-[#176B45] dark:text-[#6EE7B7]">
                    {item.num}
                  </span>
                  <span className="truncate">{item.spec}</span>
                </div>
                <h3 className="text-sm font-bold text-[#26332C] dark:text-white">{item.name}</h3>
                <p className="mt-1.5 text-xs text-[#758279] dark:text-[#9AA89F] leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7 & 8. Key Features & Solar-Powered Technology */}
      <section id="features" className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
        <div className="mb-10 max-w-2xl">
          <p className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] mb-2">
            06. Platform Capabilities
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#26332C] dark:text-white">
            Built for Practical Farmer Monitoring and Academic Evaluation.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6">
            <div className="flex items-center gap-2.5 text-[#176B45] dark:text-[#6EE7B7] mb-3">
              <Radio className="w-5 h-5" />
              <h3 className="text-base font-bold text-[#26332C] dark:text-white">
                Live Monitoring & Transparent Simulation Engine
              </h3>
            </div>
            <p className="text-sm text-[#758279] dark:text-[#9AA89F] leading-relaxed">
              Trigger simulated PIR motion detection, clear states, low battery warnings, solar
              charging cycles, device disconnections, and sensor faults. Every action updates device
              telemetry, logs database events, activates simulated LED/buzzer indicators, and
              dispatches live alerts via polling.
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6">
            <div className="flex items-center gap-2.5 text-[#E7B84B] mb-3">
              <Sun className="w-5 h-5" />
              <h3 className="text-base font-bold text-[#26332C] dark:text-white">
                Solar & Battery Telemetry
              </h3>
            </div>
            <p className="text-sm text-[#758279] dark:text-[#9AA89F] leading-relaxed">
              Track simulated battery percentage, 12V terminal voltage, 18V solar panel charging
              status, and historical energy logs with low-battery alerts.
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6">
            <div className="flex items-center gap-2.5 text-[#176B45] dark:text-[#6EE7B7] mb-3">
              <BellRing className="w-5 h-5" />
              <h3 className="text-base font-bold text-[#26332C] dark:text-white">
                Alert Resolution Center
              </h3>
            </div>
            <p className="text-sm text-[#758279] dark:text-[#9AA89F] leading-relaxed">
              Filter alerts by severity or type, mark notifications read, record resolution notes,
              and enable optional browser notifications.
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6">
            <div className="flex items-center gap-2.5 text-[#176B45] dark:text-[#6EE7B7] mb-3">
              <Sprout className="w-5 h-5" />
              <h3 className="text-base font-bold text-[#26332C] dark:text-white">
                Multi-Language Farmer UX
              </h3>
            </div>
            <p className="text-sm text-[#758279] dark:text-[#9AA89F] leading-relaxed">
              Full interface support in English, Marathi (मराठी), and Hindi (हिंदी), paired with
              Light and Dark themes and installable PWA offline resilience.
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6">
            <div className="flex items-center gap-2.5 text-[#176B45] dark:text-[#6EE7B7] mb-3">
              <ShieldCheck className="w-5 h-5" />
              <h3 className="text-base font-bold text-[#26332C] dark:text-white">
                Role-Based Security & Reports
              </h3>
            </div>
            <p className="text-sm text-[#758279] dark:text-[#9AA89F] leading-relaxed">
              Strict farmer data isolation, administrator oversight console, audit activity logs,
              plus PDF, CSV, and printable farm reports.
            </p>
          </div>
        </div>
      </section>

      {/* 9 & 10. Benefits for Farmers & Future Enhancements */}
      <section id="benefits" className="border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <div className="rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800">
              <img
                src="/src/assets/images/farmer_field_protection_1797093475534.jpg"
                alt="Farmer inspecting crops beside a solar crop protection sensor post"
                referrerPolicy="no-referrer"
                className="w-full h-80 object-cover"
              />
            </div>
          </div>
          <div className="lg:col-span-7 space-y-6">
            <div>
              <p className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] mb-2">
                07. Farmer Benefits & Future IoT Path
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#26332C] dark:text-white">
                Designed for Day-One Clarity and Future Hardware Connection.
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-[#26332C] dark:text-white flex items-center gap-2">
                  <BatteryCharging className="w-4 h-4 text-[#2E8B57]" />
                  Benefits for Farmers
                </h3>
                <p className="text-sm text-[#758279] dark:text-[#9AA89F] leading-relaxed">
                  Reduces crop damage from birds and small animals, eliminates dependence on field
                  grid wiring, lowers manual night-watch labor, and provides clear farm-level event
                  records.
                </p>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-[#26332C] dark:text-white flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#E7B84B]" />
                  Future Enhancements
                </h3>
                <p className="text-sm text-[#758279] dark:text-[#9AA89F] leading-relaxed">
                  Clean REST endpoints and separated simulation flags enable seamless future
                  integration with ESP32/GSM/LoRaWAN Arduino gateways without rewriting the platform.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 11. Frequently Asked Questions */}
      <section id="faq" className="max-w-4xl mx-auto px-6 py-16 lg:py-20">
        <div className="text-center mb-10">
          <p className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] mb-2">
            08. Frequently Asked Questions
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#26332C] dark:text-white">
            Common Questions About SolarGuard
          </h2>
        </div>

        <div className="space-y-3">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[#26332C] dark:text-white hover:bg-[#F8FAF7] dark:hover:bg-[#1A2620]"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm text-[#758279] dark:text-[#9AA89F] leading-relaxed border-t border-neutral-100 dark:border-neutral-800 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 12. Contact Section */}
      <section id="contact" className="border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] py-16 lg:py-20">
        <div className="max-w-3xl mx-auto px-6">
          <div className="mb-8">
            <p className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] mb-2">
              09. Contact & Project Inquiries
            </p>
            <h2 className="text-2xl font-bold text-[#26332C] dark:text-white">
              Have Questions About Demonstration or Deployment?
            </h2>
          </div>

          <form onSubmit={handleContactSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="contact-name" className="block text-xs font-medium mb-1.5">
                  Full Name
                </label>
                <input
                  id="contact-name"
                  type="text"
                  required
                  value={contactForm.fullName}
                  onChange={(e) => setContactForm((p) => ({ ...p, fullName: e.target.value }))}
                  placeholder="Rajesh Patil"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#176B45]"
                />
              </div>
              <div>
                <label htmlFor="contact-email" className="block text-xs font-medium mb-1.5">
                  Email Address
                </label>
                <input
                  id="contact-email"
                  type="email"
                  required
                  value={contactForm.email}
                  onChange={(e) => setContactForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="farmer@example.com"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#176B45]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="contact-subject" className="block text-xs font-medium mb-1.5">
                Subject
              </label>
              <input
                id="contact-subject"
                type="text"
                value={contactForm.subject}
                onChange={(e) => setContactForm((p) => ({ ...p, subject: e.target.value }))}
                placeholder="Project demonstration inquiry"
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#176B45]"
              />
            </div>
            <div>
              <label htmlFor="contact-message" className="block text-xs font-medium mb-1.5">
                Message
              </label>
              <textarea
                id="contact-message"
                rows={4}
                required
                minLength={10}
                value={contactForm.message}
                onChange={(e) => setContactForm((p) => ({ ...p, message: e.target.value }))}
                placeholder="Describe your farm monitoring requirement or evaluation question..."
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#176B45]"
              />
            </div>

            {contactStatus.text && (
              <p
                role="status"
                className={`text-sm ${
                  contactStatus.type === 'success' ? 'text-[#176B45] dark:text-[#6EE7B7]' : 'text-red-600'
                }`}
              >
                {contactStatus.text}
              </p>
            )}

            <button
              type="submit"
              disabled={contactStatus.type === 'submitting'}
              className="rounded-lg bg-[#176B45] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#125537] disabled:opacity-60 transition-colors"
            >
              {contactStatus.type === 'submitting' ? 'Sending...' : 'Send Inquiry'}
            </button>
          </form>
        </div>
      </section>

      {/* 13. Footer */}
      <footer className="border-t border-neutral-200 dark:border-neutral-800 py-8 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#758279] dark:text-[#9AA89F]">
          <div>
            <span className="font-bold text-[#176B45] dark:text-[#6EE7B7]">SolarGuard</span>
            <span className="mx-2">·</span>
            <span>Smart Solar-Powered Crop Protection Management System</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#about" className="hover:text-[#176B45]">About</a>
            <a href="#hardware" className="hover:text-[#176B45]">Hardware</a>
            <a href="#faq" className="hover:text-[#176B45]">FAQ</a>
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="hover:text-[#176B45] font-medium"
            >
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
