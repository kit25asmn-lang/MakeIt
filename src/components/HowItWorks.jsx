import { useMemo } from 'react';
import { getBatchStatus } from '../utils/batchSchedule';

const BATCH_WORKFLOW = [
  {
    index: '01',
    timing: 'Mon – Fri',
    title: 'Pick and customize',
    description:
      'Choose a football jersey, heavyweight hoodie, or oversized tee, dial in your proportions on the 3D fit guide, and pair up to five stitched designs before Friday 6 PM.',
  },
  {
    index: '02',
    timing: 'Friday studio run',
    title: 'Stitch in one run',
    description:
      'Every weekly order enters a single high-density embroidery run in our Lalitpur studio. Stitching strictly to order keeps thread tension uniform and avoids deadstock.',
  },
  {
    index: '03',
    timing: 'Saturday & Sunday',
    title: 'Deliver on the weekend',
    description:
      'Finished pieces are trimmed, steamed, inspected, and dispatched straight to your door over the weekend across Kathmandu Valley, Pokhara, and major Nepal cities.',
  },
];

const WEEK_DAYS = [
  { day: 'Mon', phase: 'Open' },
  { day: 'Tue', phase: 'Open' },
  { day: 'Wed', phase: 'Open' },
  { day: 'Thu', phase: 'Open' },
  { day: 'Fri', phase: '6 PM' },
  { day: 'Sat', phase: 'Drop' },
  { day: 'Sun', phase: 'Drop' },
];

export function HowItWorks() {
  const batch = useMemo(() => getBatchStatus(), []);

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-heading"
      className="bg-[#09090B] border-b border-white/[0.08]"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-16 sm:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* LEFT 5 COLS */}
          <div className="lg:col-span-5 space-y-6">
            <div>
              <span className="studio-label block mb-2">Production Rhythm</span>
              <h2
                id="how-heading"
                className="text-[clamp(1.75rem,1.25rem+2vw,2.75rem)] font-bold tracking-[-0.03em] text-[#FAFAFA] leading-[1.06]"
              >
                Weekly batch production
              </h2>
              <p className="mt-3 text-sm text-[#71717A] leading-relaxed max-w-[46ch]">
                No mass-printed warehouse stock. Every custom garment is embroidered in one
                dedicated weekly studio run so it arrives fresh over the weekend.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#121215] border border-white/[0.08] space-y-1">
              <p className="studio-label">Next weekend delivery window</p>
              <p className="font-mono text-base font-semibold text-[#FAFAFA] tnum">
                Batch {batch.batchNumber} · {batch.deliveryWindow}
              </p>
            </div>

            <div>
              <p className="studio-label mb-2.5">Weekly schedule</p>
              <div className="grid grid-cols-7 rounded-xl overflow-hidden border border-white/[0.08] bg-[#121215]">
                {WEEK_DAYS.map((item, idx) => {
                  const isWeekend = idx >= 5;
                  const isCutoff = idx === 4;
                  return (
                    <div
                      key={item.day}
                      className={`py-3 px-1 text-center ${
                        idx > 0 ? 'border-l border-white/[0.06]' : ''
                      } ${
                        isCutoff
                          ? 'bg-white text-[#09090B]'
                          : isWeekend
                          ? 'bg-[#18181B] text-[#FAFAFA]'
                          : 'text-[#A1A1AA]'
                      }`}
                    >
                      <span className="block text-xs font-semibold">{item.day}</span>
                      <span
                        className={`block font-mono text-[10px] mt-0.5 ${
                          isCutoff ? 'text-[#09090B]/75' : 'text-[#71717A]'
                        }`}
                      >
                        {item.phase}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2.5 text-xs text-[#71717A]">
                Kathmandu Valley same-weekend rider delivery; outside valley 1 to 2 extra days.
              </p>
            </div>
          </div>

          {/* RIGHT 7 COLS */}
          <ol className="lg:col-span-7 divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
            {BATCH_WORKFLOW.map((entry) => (
              <li key={entry.index} className="py-7 sm:py-8 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6">
                <div className="sm:col-span-4 flex sm:flex-col justify-between sm:justify-start gap-1">
                  <span className="font-mono text-2xl sm:text-3xl font-bold text-[#FAFAFA] tnum leading-none">
                    {entry.index}
                  </span>
                  <span className="studio-label sm:mt-2">{entry.timing}</span>
                </div>
                <div className="sm:col-span-8">
                  <h3 className="text-lg sm:text-xl font-semibold text-[#FAFAFA] tracking-[-0.02em]">
                    {entry.title}
                  </h3>
                  <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed max-w-[52ch]">
                    {entry.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
