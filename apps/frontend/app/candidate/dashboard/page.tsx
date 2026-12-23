"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const steps = [
  { name: "Personal Info", status: "Submitted" },
  { name: "ID & Address", status: "Verified" },
  { name: "Education", status: "Verified" },
  { name: "Employment", status: "Pending" },
  { name: "Approvals", status: "In Progress" },
  { name: "Offer", status: "Pending" },
];

export default function CandidateDashboard() {

  const router = useRouter();

  const [activeStep, setActiveStep] = useState("");

  const [progress] = useState(70);

  const sections = [
    { name: "Personal Information", url: "/candidate/personal-info" },
    { name: "Employment History", url: "/candidate/employment" },
    { name: "Education Details", url: "/candidate/education" },
    { name: "Address Details", url: "/candidate/address" },
    { name: "PF / UAN Details", url: "/candidate/pf-uan" },
    { name: "BGV Information", url: "/candidate/bgv" },
    { name: "Document Upload", url: "/candidate/documents" },
  ];

  return (

    <main className="min-h-screen bg-[#081526] text-white p-5 md:p-8">

      <div className="max-w-7xl mx-auto border border-slate-700 rounded-2xl overflow-hidden bg-[#14263e]">

        {/* HEADER */}

        <header className="border-b border-slate-700 px-7 py-5 flex justify-between items-center">

          <div className="flex items-center gap-3">

            <div>
              <h2 className="font-bold">
                TechStar - Preboarding
              </h2>

              <p className="text-teal-400 text-xs tracking-widest">
                SECURE PORTAL
              </p>
            </div>

          </div>

          <div className="flex items-center gap-5">

            <span className="text-slate-300 text-sm">
              Steve Rogers - ID 482193
            </span>

            <button
              onClick={() => router.push("/candidate/login")}
              className="text-red-400 text-sm"
            >
              Logout
            </button>

          </div>

        </header>

        {/* WELCOME */}

        <section className="p-7 md:p-10">

          <h1 className="text-3xl font-bold">
            Welcome, Steve.
          </h1>

          <p className="text-slate-400 text-sm mt-2">
            Senior Software Engineer | Chennai | Joining 21 Sep 2026
          </p>

          {/* PROGRESS */}

          <div className="mt-7">

            <div className="w-full h-2 bg-slate-700 rounded-full overflow-hidden">

              <div
                className="h-full bg-teal-400 rounded-full"
                style={{ width: `${progress}%` }}
              />

            </div>

            <p className="text-teal-400 text-xs mt-3 tracking-widest">
              PROGRESS - {progress}% COMPLETE
            </p>

          </div>

          {/* TIMELINE */}

          <div className="grid grid-cols-2 md:grid-cols-6 gap-5 mt-9">

            {steps.map((step) => (

              <div key={step.name}>

                <div className={`text-xl mb-2 ${
                  step.status === "Verified" ||
                  step.status === "Submitted"
                    ? "text-teal-400"
                    : step.status === "In Progress"
                    ? "text-yellow-400"
                    : "text-slate-500"
                }`}>

                  {step.status === "Verified" ||
                   step.status === "Submitted"
                    ? "✓"
                    : step.status === "In Progress"
                    ? "●"
                    : "○"}

                </div>

                <p className="font-semibold text-sm">
                  {step.name}
                </p>

                <p className="text-xs text-slate-400">
                  {step.status}
                </p>

              </div>

            ))}

          </div>

          {/* PENDING ACTIONS AND NOTIFICATIONS */}

          <div className="grid md:grid-cols-2 gap-6 mt-20">

            <div className="border border-yellow-600/50 bg-[#252f3a] rounded-xl p-6">

              <p className="text-yellow-400 text-xs tracking-widest mb-4">
                PENDING ACTION
              </p>

              <h3 className="font-semibold">
                Complete Employment Details
              </h3>

              <p className="text-slate-400 text-sm mt-3">
                Please submit your previous employment information.
              </p>

              <button
                onClick={() => router.push("/candidate/employment")}
                className="mt-5 bg-teal-600 px-5 py-2 rounded-lg text-sm hover:bg-teal-500"
              >
                Complete Now
              </button>

            </div>

            <div className="border border-teal-600/50 bg-[#103448] rounded-xl p-6">

              <p className="text-teal-400 text-xs tracking-widest mb-5">
                LATEST NOTIFICATIONS
              </p>

              <div className="space-y-4 text-sm">

                <p>✓ Aadhaar verified</p>

                <p>✓ Education verified</p>

                <p className="text-yellow-400">
                  ⌛ Approval routing initiated
                </p>

              </div>

            </div>

          </div>

          {/* CANDIDATE ACTION SECTIONS */}

          <div className="mt-12">

            <h2 className="text-xl font-bold mb-5">
              Complete Your Preboarding
            </h2>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">

              {sections.map((section) => (

                <button
                  key={section.name}
                  onClick={() => router.push(section.url)}
                  className="text-left p-5 rounded-xl border border-slate-600 hover:border-teal-400 hover:bg-[#1c344e] transition"
                >

                  <p className="font-semibold">
                    {section.name}
                  </p>

                  <p className="text-teal-400 text-sm mt-3">
                    View / Submit Details →
                  </p>

                </button>

              ))}

            </div>

          </div>

        </section>

      </div>

    </main>

  );
}