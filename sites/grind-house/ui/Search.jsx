import React, {useState} from 'react'
import { MapPinIcon, SearchIcon } from "lucide-react"
export function SearchBar({ filters, navigate }) {
  const [what, setWhat] = useState(filters.q ?? "");
  const [where, setWhere] = useState(filters.where ?? "");

  function submit(event) {
    event.preventDefault();
    navigate({ q: what.trim(), where: where.trim() });
  }

  return (
    <form
      role="search"
      onSubmit={submit}
      className="flex flex-col gap-2 rounded-2xl border bg-card p-2 shadow-sm sm:flex-row sm:items-center sm:gap-0"
    >
      <div className="flex flex-1 items-center gap-2 px-3">
        <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
        <label htmlFor="q" className="sr-only">
          What
        </label>
        <input
          id="q"
          name="q"
          value={what}
          onChange={(event) => setWhat(event.target.value)}
          placeholder="Job title, skill, or company"
          className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="hidden h-6 w-px bg-border sm:block" />
      <div className="flex flex-1 items-center gap-2 px-3">
        <MapPinIcon className="size-4 shrink-0 text-muted-foreground" />
        <label htmlFor="where" className="sr-only">
          Where
        </label>
        <input
          id="where"
          name="where"
          value={where}
          onChange={(event) => setWhere(event.target.value)}
          placeholder="City or country code, e.g. Singapore or TH"
          className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <button type="submit" className="primary h-10 px-6">
        Find jobs
      </button>
    </form>
  );
}

export function Section({ title, children }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</legend>
      {children}
    </fieldset>
  );
}
