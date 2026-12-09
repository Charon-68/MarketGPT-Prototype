"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Slider as SliderPrimitive } from "radix-ui"
import { useLens } from "@/components/glass/use-refraction"

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root>) {
  const _values = React.useMemo(
    () =>
      Array.isArray(value)
        ? value
        : Array.isArray(defaultValue)
          ? defaultValue
          : [min, max],
    [value, defaultValue, min, max]
  )

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      className={cn(
        "relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col",
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative grow overflow-hidden rounded-full bg-muted data-horizontal:h-1 data-horizontal:w-full data-vertical:h-full data-vertical:w-1"
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          className="absolute bg-primary select-none data-horizontal:h-full data-vertical:w-full"
        />
      </SliderPrimitive.Track>
      {Array.from({ length: _values.length }, (_, index) => (
        <SliderThumb
          key={index}
          className="relative block size-4 shrink-0 rounded-full border border-white/70 bg-white/90 shadow-[0_1px_3px_oklch(0_0_0/35%),inset_0_1px_0_white] ring-ring/50 transition-[scale,box-shadow,background-color] duration-(--dur-lens) ease-(--ease-lens) select-none after:absolute after:-inset-2 pointer-coarse:after:-inset-3.5 hover:ring-3 focus-visible:ring-3 focus-visible:outline-hidden active:scale-[1.45] active:bg-white/25 active:[backdrop-filter:var(--glass-refract,blur(2px))] motion-reduce:transition-none disabled:pointer-events-none disabled:opacity-50"
        />
      ))}
    </SliderPrimitive.Root>
  )
}

/** A clear glass thumb; while held it swells into a lens that bends the track (Chromium). */
function SliderThumb({ ref, ...props }: React.ComponentProps<typeof SliderPrimitive.Thumb>) {
  const lens = useLens<HTMLSpanElement>(ref, { bevel: 7, strength: 5, blur: 0 })
  return <SliderPrimitive.Thumb data-slot="slider-thumb" {...props} ref={lens} />
}

export { Slider }
