import { useMemo } from 'react';
import { getBatchStatus } from '../utils/batchSchedule';

const BATCH_WORKFLOW = [
  {
    index: '01',
    timing: 'Mon to Fri',
    title: 'Pick and customize',
    description:
      'Choose a football jersey, heavyweight hoodie, or oversized tee, dial in your proportions on the 3D fit guide, and pair up to three stitched designs before Friday 6 PM.',
  },
  {
    index: '02',
    timing: 'Friday night studio run',
    title: 'Stitch in one run',
    description:
      'Every weekly order enters a single high-density embroidery run in our Lalitpur studio. Stitching strictly to order keeps thread tension uniform and avoids deadstock piles.',
  },
  {
    index: '03',
    timing: 'Saturday and Sunday',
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
      className="bg-[#FAFAFA] dark:bg-[#0B0C0E] border-b border-[#DFDFDC] dark:border-[#242730] transition-colors duration-200"
    >
      <div className="max-w-[1400px] 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* LEFT 5 COLS: Editorial Overview & 7-Day Schedule Strip */}
          <div className="lg:col-span-5 space-y-6">
            <div>
              <h2
                id="how-heading"
                className="font-display text-[clamp(1.75rem,1.25rem+2vw,2.75rem)] font-extrabold tracking-[-0.03em] text-[#0B0C0E] dark:text-[#F5F5F2] leading-[1.04]"
              >
                Weekly batch production
              </h2>
              <p className="mt-3 text-sm sm:text-base text-[#52565E] dark:text-[#9DA1AA] leading-relaxed max-w-[46ch]">
                No mass-printed warehouse stock. Every custom garment is embroidered in one
                dedicated weekly studio run so it arrives fresh over the weekend.
              </p>
            </div>

            <div className="p-4 border border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52565E] dark:text-[#9DA1AA]">
                Next weekend delivery window
              </p>
              <p className="font-display text-lg font-extrabold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">
                Batch {batch.batchNumber}: {batch.deliveryWindow}
              </p>
            </div>

            {/* Compact Monochrome 7-Day Rhythm */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#52565E] dark:text-[#9DA1AA] mb-2.5">
                Weekly schedule
              </p>
              <div className="grid grid-cols-7 border-t border-l border-[#DFDFDC] dark:border-[#242730]">
                {WEEK_DAYS.map((item, idx) => {
                  const isWeekend = idx >= 5;
                  const isCutoff = idx === 4;
                  return (
                    <div
                      key={item.day}
                      className={`py-2.5 px-1 text-center border-r border-b border-[#DFDFDC] dark:border-[#242730] ${
                        isCutoff
                          ? 'bg-[#1F4BFF] text-[#F5F5F2]'
                          : isWeekend
                          ? 'bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E]'
                          : 'bg-[#FAFAFA] dark:bg-[#121419] text-[#0B0C0E] dark:text-[#F5F5F2]'
                      }`}
                    >
                      <span className="block text-xs font-bold">{item.day}</span>
                      <span
                        className={`block text-[10px] mt-0.5 ${
                          isCutoff || isWeekend
                            ? 'opacity-85'
                            : 'text-[#52565E] dark:text-[#9DA1AA]'
                        }`}
                      >
                        {item.phase}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2.5 text-xs text-[#52565E] dark:text-[#9DA1AA]">
                Kathmandu Valley same-weekend rider delivery; outside valley 1 to 2 extra days.
              </p>
            </div>
          </div>

          {/* RIGHT 7 COLS: Architectural Editorial Ledger */}
          <ol className="lg:col-span-7 divide-y divide-[#DFDFDC] dark:divide-[#242730] border-t border-b border-[#DFDFDC] dark:border-[#242730]">
            {BATCH_WORKFLOW.map((entry) => (
              <li key={entry.index} className="py-7 sm:py-8 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6">
                <div className="sm:col-span-4 flex sm:flex-col justify-between sm:justify-start gap-1">
                  <span className="font-display text-2xl sm:text-3xl font-extrabold text-[#1F4BFF] dark:text-[#5E86FF] tnum leading-none">
                    {entry.index}
                  </span>
                  <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[#52565E] dark:text-[#9DA1AA] sm:mt-2">
                    {entry.timing}
                  </span>
                </div>
                <div className="sm:col-span-8">
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#0B0C0E] dark:text-[#F5F5F2] tracking-tight">
                    {entry.title}
                  </h3>
                  <p className="mt-2 text-sm sm:text-[15px] text-[#52565E] dark:text-[#9DA1AA] leading-relaxed max-w-[52ch]">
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
