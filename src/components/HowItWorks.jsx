import { useMemo } from 'react';
import { getBatchStatus } from '../utils/batchSchedule';

const BATCH_STEPS = [
  {
    number: '1',
    timing: 'Monday to Friday',
    title: 'Pick and customize',
    description:
      'Choose your heavyweight tee or hoodie blank, pick up to three placements, dial in your size on the 3D fit model, and select from our Chinese, Korean & Anime embroidery vault (or upload your own artwork) before Friday 6 PM.',
  },
  {
    number: '2',
    timing: 'Friday night studio run',
    title: 'We stitch in batches',
    description:
      'Every order from the week enters a single high-density embroidery run in our Kathmandu studio. Stitching to order eliminates deadstock waste and keeps garment quality consistent.',
  },
  {
    number: '3',
    timing: 'Saturday and Sunday',
    title: 'Weekend drop delivery',
    description:
      'Finished pieces are trimmed, steamed, quality-checked, and dispatched straight to your door over the weekend across Kathmandu Valley, Pokhara, and major Nepal cities.',
  },
];

const WEEK_DAYS = [
  { day: 'Mon', phase: 'Order' },
  { day: 'Tue', phase: 'Order' },
  { day: 'Wed', phase: 'Order' },
  { day: 'Thu', phase: 'Order' },
  { day: 'Fri', phase: 'Cutoff 6 PM' },
  { day: 'Sat', phase: 'Deliver' },
  { day: 'Sun', phase: 'Deliver' },
];

export function HowItWorks() {
  const batch = useMemo(() => getBatchStatus(), []);

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-heading"
      className="bg-[#F7F7F5] dark:bg-[#0A0B0E] border-b border-[#D4D7D1] dark:border-[#282C36] transition-colors duration-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18 lg:py-22">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div>
            <h2
              id="how-heading"
              className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-black dark:text-[#F5F6F3]"
            >
              How the weekly batch works
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#4B4F56] dark:text-[#A0A6B2] max-w-[58ch]">
              No mass-printed warehouse piles. We stitch every custom garment to order in one
              weekly studio batch so your piece arrives fresh on the weekend.
            </p>
          </div>

          <div className="self-start md:self-auto px-4 py-2.5 rounded border border-[#D4D7D1] dark:border-[#282C36] bg-[#EAECE8] dark:bg-[#14161B] text-xs sm:text-sm">
            <span className="text-[#4B4F56] dark:text-[#A0A6B2]">Next weekend delivery: </span>
            <span className="font-semibold text-black dark:text-[#F5F6F3] tnum">{batch.deliveryWindow}</span>
          </div>
        </div>

        {/* 3 Sequential Steps */}
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {BATCH_STEPS.map((step) => (
            <li
              key={step.number}
              className="pt-6 border-t-2 border-black dark:border-[#F5F6F3]/80 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-4">
                  <span className="font-display text-4xl font-extrabold text-[#1F4BFF] dark:text-[#608CFF] tnum">
                    {step.number}
                  </span>
                  <span className="text-xs font-semibold text-[#4B4F56] dark:text-[#A0A6B2]">
                    {step.timing}
                  </span>
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-black dark:text-[#F5F6F3]">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-sm sm:text-[15px] text-[#4B4F56] dark:text-[#A0A6B2] leading-relaxed max-w-[44ch]">
                  {step.description}
                </p>
              </div>
            </li>
          ))}
        </ol>

        {/* Compact Weekly Rhythm Bar */}
        <div className="mt-12 rounded-md bg-[#EAECE8] dark:bg-[#14161B] border border-[#D4D7D1] dark:border-[#282C36] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <p className="text-sm font-semibold text-black dark:text-[#F5F6F3]">
              Batch {batch.batchNumber} weekly rhythm
            </p>
            <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2]">
              Kathmandu Valley same-weekend rider delivery; outside valley 1 to 2 extra days
            </p>
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {WEEK_DAYS.map((item, idx) => {
              const isWeekend = idx >= 5;
              const isCutoff = idx === 4;
              return (
                <div
                  key={item.day}
                  className={`p-2 sm:p-2.5 rounded text-center border ${
                    isWeekend
                      ? 'bg-[#0D7A4F] border-[#0D7A4F] text-white'
                      : isCutoff
                      ? 'bg-[#1F4BFF] border-[#1F4BFF] text-white'
                      : 'bg-white dark:bg-[#191C23] border-[#D4D7D1] dark:border-[#2D323E] text-black dark:text-[#F5F6F3]'
                  }`}
                >
                  <span className="block text-xs sm:text-sm font-bold">{item.day}</span>
                  <span
                    className={`block text-[10px] sm:text-[11px] mt-0.5 ${
                      isWeekend || isCutoff ? 'text-white/90' : 'text-[#4B4F56] dark:text-[#A0A6B2]'
                    }`}
                  >
                    {item.phase}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
