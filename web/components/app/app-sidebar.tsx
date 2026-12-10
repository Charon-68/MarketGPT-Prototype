"use client";

import { ExternalLink, Sparkles } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { NAV_DATA, NAV_MAIN, type NavItem } from "@/components/app/nav";
import { ScopedLink } from "@/components/app/scoped-link";
import { BrandMark, BrandName } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { onReportAdded } from "@/lib/report-additions";
import { cn } from "@/lib/utils";

function NavGroup({ label, items }: { label: string; items: NavItem[] }) {
  const pathname = usePathname();
  // Change blindness: when the copilot adds to the report, carry the eye to the Report item.
  const [pop, setPop] = useState(false);
  useEffect(() => onReportAdded(() => setPop(true)), []);
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const active = item.href === "/workspace" ? pathname === "/workspace" : pathname.startsWith(item.href);
            return (
              <SidebarMenuItem
                key={item.href}
                className={cn(item.href === "/workspace/reports" && pop && "nav-pop origin-left")}
                onAnimationEnd={() => setPop(false)}
              >
                <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                  <ScopedLink href={item.href}>
                    <item.icon />
                    <span>{item.title}</span>
                    {item.badge && (
                      <Badge variant="secondary" className="ml-auto h-4 gap-0.5 px-1.5 text-[10px] font-medium">
                        <Sparkles className="size-2.5" />
                        {item.badge}
                      </Badge>
                    )}
                  </ScopedLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <ScopedLink href="/workspace">
                <BrandMark size={30} />
                <div className="grid flex-1 text-left leading-tight">
                  <BrandName className="truncate text-sm" />
                  <span className="text-muted-foreground truncate text-xs">Agency workspace</span>
                </div>
              </ScopedLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavGroup label="Analyse" items={NAV_MAIN} />
        <NavGroup label="Data & trust" items={NAV_DATA} />
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Client portal preview" className="text-muted-foreground">
              <ScopedLink href="/workspace/settings?tab=portal">
                <ExternalLink />
                <span>Client portal</span>
              </ScopedLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <p className="text-muted-foreground px-2 pb-1 text-[10px] leading-snug group-data-[collapsible=icon]:hidden">
          Concept build · synthetic data · not affiliated with YPoint Combinator
        </p>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
