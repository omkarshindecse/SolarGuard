import React, { useState } from 'react';
import {
  BatteryCharging,
  Cpu,
  Gauge,
  Radio,
  Siren,
  Sun,
  Zap,
} from 'lucide-react';

interface WorkflowStage {
  step: number;
  title: string;
  component: string;
  spec: string;
  summary: string;
  icon: React.ReactNode;
}

const STAGES: WorkflowStage[] = [
  {
    step: 1,
    title: 'Solar Energy Capture',
    component: 'Solar Photovoltaic Panel',
    spec: '18V / 10W–20W DC Output',
    summary:
      'Converts sunlight directly into DC electrical power for autonomous operation in remote agricultural fields without mains electricity.',
    icon: <Sun className="w-5 h-5" />,
  },
  {
    step: 2,
    title: 'Charge Regulation',
    component: 'Solar Charge Controller',
    spec: 'PWM / MPPT Overcharge Protection',
    summary:
      'Regulates solar panel voltage and prevents battery overcharging or reverse nighttime discharge.',
    icon: <Gauge className="w-5 h-5" />,
  },
  {
    step: 3,
    title: 'Energy Storage',
    component: 'Rechargeable 12V Battery',
    spec: '12V 7Ah Sealed Lead-Acid / LiFePO4',
    summary:
      'Stores daytime solar energy to keep crop protection running continuously through nights and overcast periods.',
    icon: <BatteryCharging className="w-5 h-5" />,
  },
  {
    step: 4,
    title: 'Voltage Stabilization',
    component: 'DC Voltage Regulator',
    spec: '7805 / Buck Converter · 5V Stable',
    summary:
      'Steps down 12V battery power to a steady 5V DC supply safe for the Arduino Uno and PIR sensor.',
    icon: <Zap className="w-5 h-5" />,
  },
  {
    step: 5,
    title: 'Motion Detection',
    component: 'PIR Motion Detection Sensor',
    spec: 'HC-SR501 Passive Infrared · 120° Cone',
    summary:
      'Senses infrared heat changes caused by birds or small animals entering the protected crop perimeter.',
    icon: <Radio className="w-5 h-5" />,
  },
  {
    step: 6,
    title: 'Microcontroller Processing',
    component: 'Arduino Uno Controller',
    spec: 'ATmega328P · Digital I/O Logic',
    summary:
      'Reads the PIR sensor signal, filters brief false triggers, and drives warning output pins immediately.',
    icon: <Cpu className="w-5 h-5" />,
  },
  {
    step: 7,
    title: 'Visual & Audio Warning',
    component: 'Flashing LED & Piezo Buzzer',
    spec: 'High-Intensity Strobe + Acoustic Deterrent',
    summary:
      'Activates flashing light and buzzer sound simultaneously to scare birds and small animals away harmlessly.',
    icon: <Siren className="w-5 h-5" />,
  },
];

export const HardwareWorkflow: React.FC = () => {
  const [selectedStep, setSelectedStep] = useState<number>(1);
  const activeStage = STAGES.find((s) => s.step === selectedStep) ?? STAGES[0];

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 mb-6">
        <div>
          <h3 className="text-lg font-bold text-[#26332C] dark:text-white">
            Interactive System Workflow
          </h3>
          <p className="text-sm text-[#758279] dark:text-[#9AA89F]">
            Click any stage in the Solar Powered Crop Protection System pipeline to inspect its role.
          </p>
        </div>
        <span className="text-xs font-mono-num text-[#176B45] dark:text-[#6EE7B7]">
          Stage {activeStage.step} of {STAGES.length}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {STAGES.map((stage) => {
          const active = stage.step === selectedStep;
          return (
            <button
              key={stage.step}
              type="button"
              onClick={() => setSelectedStep(stage.step)}
              className={`flex flex-col items-start text-left rounded-lg border p-3 transition-all ${
                active
                  ? 'border-[#176B45] bg-[#176B45] text-white shadow-sm'
                  : 'border-neutral-200 dark:border-neutral-800 bg-[#F8FAF7] dark:bg-[#0D1411] text-[#26332C] dark:text-[#EDF2EE] hover:border-[#2E8B57]'
              }`}
            >
              <div className="flex items-center justify-between w-full mb-2">
                <span
                  className={`text-xs font-mono-num font-semibold ${
                    active ? 'text-[#E7B84B]' : 'text-[#176B45] dark:text-[#6EE7B7]'
                  }`}
                >
                  0{stage.step}
                </span>
                <span className={active ? 'text-[#E7B84B]' : 'text-[#2E8B57]'}>{stage.icon}</span>
              </div>
              <span className="text-xs font-semibold leading-snug">{stage.title}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#F8FAF7] dark:bg-[#0D1411] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#758279] dark:text-[#9AA89F]">
            <span className="font-semibold text-[#176B45] dark:text-[#6EE7B7]">
              {activeStage.component}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{activeStage.spec}</span>
          </div>
          <h4 className="text-base font-bold text-[#26332C] dark:text-white">
            {activeStage.step}. {activeStage.title}
          </h4>
          <p className="text-sm text-[#758279] dark:text-[#9AA89F] max-w-3xl leading-relaxed">
            {activeStage.summary}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedStep((prev) => (prev <= 1 ? STAGES.length : prev - 1))}
            className="rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-1.5 text-xs font-medium text-[#26332C] dark:text-[#EDF2EE] hover:bg-white dark:hover:bg-[#141E19]"
          >
            Previous
          </button>
          <button
            type="button"
            onClick={() => setSelectedStep((prev) => (prev >= STAGES.length ? 1 : prev + 1))}
            className="rounded-lg bg-[#176B45] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#125537]"
          >
            Next Stage
          </button>
        </div>
      </div>
    </div>
  );
};
