"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CandidateLogin() {
  const router = useRouter();

  const [candidateId, setCandidateId] = useState("");
  const [password, setPassword] = useState("");

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();

    if (!candidateId || !password) {
      alert("Please enter Candidate ID and Password");
      return;
    }

    // Temporary frontend navigation.
    // Connect authentication API before production.
    router.push("/candidate/dashboard");
  };

  return (
    <div className="min-h-screen bg-[#081526] flex items-center justify-center p-5">

      <div className="w-full max-w-md bg-[#14263e] border border-slate-700 rounded-2xl p-9 shadow-2xl">

        <div className="text-center mb-8">

          <h1 className="text-white text-2xl font-bold mt-5">
            TechStar Preboarding
          </h1>

          <p className="text-teal-400 text-xs tracking-widest mt-2">
            SECURE CANDIDATE PORTAL
          </p>

        </div>

        <h2 className="text-white text-xl font-semibold mb-2">
          Candidate Login
        </h2>

        <p className="text-slate-400 text-sm mb-7">
          Enter your credentials to continue onboarding.
        </p>

        <form onSubmit={handleLogin} className="space-y-5">

          <div>
            <label className="text-slate-300 text-sm">
              Candidate ID
            </label>

            <input
              value={candidateId}
              onChange={(e) => setCandidateId(e.target.value)}
              placeholder="Enter Candidate ID"
              className="w-full mt-2 p-3 rounded-lg bg-[#0d1d31] border border-slate-600 text-white outline-none focus:border-teal-400"
            />
          </div>

          <div>
            <label className="text-slate-300 text-sm">
              Password
            </label>

            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter Password"
              className="w-full mt-2 p-3 rounded-lg bg-[#0d1d31] border border-slate-600 text-white outline-none focus:border-teal-400"
            />
          </div>

          <button
            type="submit"
            className="w-full bg-teal-500 hover:bg-teal-600 text-white font-semibold py-3 rounded-lg"
          >
            Sign In
          </button>

        </form>

        <p className="text-center text-slate-500 text-xs mt-8">
          © 2026 TechStar Preboarding Platform
        </p>

      </div>

    </div>
  );
}