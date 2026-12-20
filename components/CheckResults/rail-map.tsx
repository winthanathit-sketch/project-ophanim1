"use client";

import { useEffect, useId, useState } from "react";
import type { GlobeDrawing } from "@/lib/ti/geo/rail-globe";
import type { RailPlace } from "@/lib/ti/geo/rail-place";
import { Typed } from "./live";

/**
 * Where the subject is, as a whole globe filling the rail, in the verdict's
 * colour.
 *
 * This file is only the frame. The atlas and d3 live in `rail-globe.ts` and come
 * in through a dynamic import once the page is up, so the result page's own
 * bundle does not grow, and the browser caches the chunk for every result
 * after the first. The caption renders at once; the globe follows.
 */

// The drawing's box, repeated rather than imported so this file does not pull
// rail-globe.ts into the page's bundle.
const W = 320;
const H = 380;

export function RailMap({ place }: Readonly<{ place: RailPlace }>) {
    const [drawing, setDrawing] = useState<GlobeDrawing | null>(null);
    // A street map when a provider gave a point; the globe stays one click away
    // (and is the only view for a country-only place).
    const [view, setView] = useState<"map" | "globe">("map");
    const { lat, lon, countryCode } = place;
    useEffect(() => {
        let live = true;
        import("@/lib/ti/geo/rail-globe")
            .then((m) => {
                if (live) setDrawing(m.drawGlobe({ lat, lon, countryCode }));
            })
            .catch(() => {
                // A chunk that fails to load leaves the caption to stand alone.
            });
        return () => {
            live = false;
        };
    }, [lat, lon, countryCode]);
    const exact = lat !== undefined && lon !== undefined;
    const showMap = exact && view === "map";

    return (
        <figure className="absolute inset-0 m-0">
            {showMap ? (
                <StreetMap lat={lat} lon={lon} />
            ) : (
                drawing && <Globe d={drawing} exact={exact} />
            )}
            {exact && (
                <div className="absolute top-3 right-3 z-10 flex overflow-hidden rounded-md border border-border bg-card/90 font-mono text-[10.5px] backdrop-blur">
                    {(["map", "globe"] as const).map((v) => (
                        <button
                            key={v}
                            type="button"
                            onClick={() => setView(v)}
                            aria-pressed={view === v}
                            className={
                                view === v
                                    ? "bg-primary px-2.5 py-1 text-primary-foreground uppercase"
                                    : "px-2.5 py-1 text-muted-foreground uppercase hover:text-foreground"
                            }
                        >
                            {v}
                        </button>
                    ))}
                </div>
            )}
            <figcaption className="absolute inset-x-0 bottom-0 bg-linear-to-t from-card via-card/85 to-transparent px-4 pt-8 pb-3">
                {place.label && (
                    <p className="text-[13px] text-foreground">
                        <Typed text={place.label} />
                    </p>
                )}
                <p className="font-mono text-[10.5px] text-muted-foreground">
                    <Typed text={exact ? degrees(lat, lon) : "country only, no coordinates"} />
                </p>
                {exact && (
                    <a
                        href={`https://www.google.com/maps/search/?api=1&query=${lat},${lon}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-block font-mono text-[10.5px] text-primary hover:underline"
                    >
                        Open in Google Maps ↗
                    </a>
                )}
            </figcaption>
        </figure>
    );
}

/**
 * OpenStreetMap at city zoom with a marker on the provider's point. Keyless
 * and served by OSM itself; darkened with a filter on the dark theme so it sits
 * in the console instead of glaring out of it. The point is a geolocation
 * estimate for the network, not a street address.
 */
function StreetMap({ lat = 0, lon = 0 }: Readonly<{ lat?: number; lon?: number }>) {
    const d = 0.08;
    const bbox = [lon - d, lat - d * 0.6, lon + d, lat + d * 0.6].map((n) => n.toFixed(4)).join(",");
    return (
        <iframe
            title={`Map around ${degrees(lat, lon)}`}
            src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat.toFixed(5)},${lon.toFixed(5)}`}
            loading="lazy"
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-same-origin"
            className="absolute inset-0 size-full border-0 dark:[filter:invert(0.92)_hue-rotate(180deg)_saturate(0.6)_brightness(0.95)]"
        />
    );
}

function Globe({ d, exact }: Readonly<{ d: GlobeDrawing; exact: boolean }>) {
    // useId can return characters a url(#...) reference does not survive.
    const clip = `globe${useId().replaceAll(/[^\w-]/g, "")}`;
    // A country-only place is an estimate, so everything that marks it is
    // dashed: the crosshair and the ring say "about here", not "here".
    const dash = exact ? undefined : "2 3";
    const [x, y] = d.point ?? [W / 2, H / 2 - 16];
    return (
        <svg
            viewBox={`0 0 ${W} ${H}`}
            // Fit, not fill: the whole globe is the picture, so a rail taller
            // than the drawing letterboxes it rather than cropping its sides.
            preserveAspectRatio="xMidYMid meet"
            className="absolute inset-0 size-full"
            role="img"
            aria-label={`Globe centred on ${degrees(d.lat, d.lon)}`}
        >
            <clipPath id={clip}>
                <path d={d.sphere} />
            </clipPath>
            <path d={d.sphere} className="fill-foreground/[0.06]" />
            <path d={d.graticule} className="fill-none stroke-foreground/[0.12]" />
            <path d={d.land} className="fill-foreground/[0.22] stroke-card" strokeWidth={0.5} />
            {d.country && (
                <path d={d.country} className="fill-current/60 stroke-current" strokeWidth={0.6} />
            )}
            <g
                className="stroke-current"
                strokeWidth={0.6}
                opacity={0.45}
                strokeDasharray={dash}
                clipPath={`url(#${clip})`}
            >
                <line x1={0} x2={W} y1={y} y2={y} />
                <line x1={x} x2={x} y1={0} y2={H} />
            </g>
            <path
                d={d.ring}
                className={exact ? "fill-current/15 stroke-current" : "fill-none stroke-current"}
                strokeWidth={1}
                strokeDasharray={exact ? undefined : "3 2"}
            />
            {d.point && <circle cx={x} cy={y} r={3.6} className="fill-current" />}
            <path d={d.sphere} className="fill-none stroke-foreground/30" strokeWidth={0.8} />
        </svg>
    );
}

function degrees(lat = 0, lon = 0): string {
    const ns = lat >= 0 ? "N" : "S";
    const ew = lon >= 0 ? "E" : "W";
    return `${Math.abs(lat).toFixed(2)}${ns} ${Math.abs(lon).toFixed(2)}${ew}`;
}
