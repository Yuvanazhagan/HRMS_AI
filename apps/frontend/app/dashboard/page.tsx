"use client";

import { useEffect, useState } from "react";

interface Candidate {
  id: string;
  name: string;
  mobile: string;
  email: string;
  client: string;
  hiringType: string;
  position: string;
  stage: string;
  status: string;
  createdAt: string;
}


export default function Dashboard() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [activeTab, setActiveTab] = useState("dashboard");

  const [form, setForm] = useState({
    name: "",
    mobile: "",
    email: "",
    client: "",
    hiringType: "",
    position: "",
  });

  const [message, setMessage] = useState("");

  const [submitting, setSubmitting] = useState(false);

  const [search, setSearch] = useState("");

  const [filterStage, setFilterStage] = useState("All");

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  useEffect(() => {
    let cancelled = false;

    fetch("/api/candidates")
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(data?.error || `Request failed (${response.status})`);
        }
        return data;
      })
      .then((data) => {
        if (!cancelled && Array.isArray(data)) {
          setCandidates(data);
        }
      })
      .catch((error: Error) => {
        if (!cancelled) {
          setMessage(`Could not load candidates: ${error.message}`);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const createCandidate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (
      !form.name ||
      !form.mobile ||
      !form.email ||
      !form.client ||
      !form.hiringType ||
      !form.position
    ) {
      setMessage("Please complete all mandatory fields.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      setMessage("Please enter a valid email address.");
      return;
    }

    if (!/^\d{10}$/.test(form.mobile)) {
      setMessage("Please enter a valid 10-digit mobile number.");
      return;
    }

    setSubmitting(true);
    setMessage("");

    try {
      const response = await fetch("/api/candidates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setMessage(data.error || `Could not create candidate (HTTP ${response.status}).`);
        return;
      }

      const candidate: Candidate = data;
      setCandidates((previous) => [
        candidate,
        ...previous.filter((item) => item.id !== candidate.id),
      ]);

      const email = data.welcomeEmail as
        | { status?: string; to?: string; error?: string }
        | undefined;
      let successMessage = `Candidate created successfully! ID: ${candidate.id}`;
      if (email?.status === "sent") {
        successMessage += ` Welcome email sent to ${email.to}.`;
      } else if (email?.status === "failed") {
        successMessage += ` Welcome email could not be sent: ${email.error || "unknown error"}.`;
      }
      setMessage(successMessage);

      setForm({
        name: "",
        mobile: "",
        email: "",
        client: "",
        hiringType: "",
        position: "",
      });

      setActiveTab("pipeline");
    } catch {
      setMessage("Could not reach the backend API. Make sure the backend is running on port 7071.");
    } finally {
      setSubmitting(false);
    }
  };

  const filteredCandidates = candidates.filter((candidate) => {
    const matchesSearch =
      candidate.name.toLowerCase().includes(search.toLowerCase()) ||
      candidate.id.toLowerCase().includes(search.toLowerCase()) ||
      candidate.email.toLowerCase().includes(search.toLowerCase());

    const matchesStage =
      filterStage === "All" || candidate.stage === filterStage;

    return matchesSearch && matchesStage;
  });

  return (
    <div className="min-h-screen bg-slate-100">

      {/* HEADER */}

      <header className="bg-slate-900 text-white px-8 py-5 flex justify-between items-center">

        <div>
          <h1 className="text-2xl font-bold">
            TechStar AI
          </h1>

          <p className="text-sm text-slate-300">
            Preboarding Management Platform
          </p>
        </div>

        <div className="flex items-center gap-5">

          <div className="text-right">
            <p className="font-semibold">HR / Recruiter</p>
            <p className="text-xs text-slate-300">
              Administrator
            </p>
          </div>

          <button
            onClick={() => {
              window.location.href = "/";
            }}
            className="bg-red-500 px-4 py-2 rounded-lg hover:bg-red-600"
          >
            Logout
          </button>

        </div>

      </header>

      <div className="flex">

        {/* SIDEBAR */}

        <aside className="w-64 bg-white min-h-screen shadow-sm p-5">

          <p className="text-xs font-semibold text-gray-400 mb-4">
            MAIN MENU
          </p>

          {[
            ["dashboard", "Dashboard"],
            ["create", "Create Candidate"],
            ["pipeline", "Candidate Pipeline"],
          ].map(([key, label]) => (

            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`w-full text-left px-4 py-3 rounded-lg mb-2 ${
                activeTab === key
                  ? "bg-blue-600 text-white"
                  : "text-gray-700 hover:bg-slate-100"
              }`}
            >
              {label}
            </button>

          ))}

        </aside>

        {/* MAIN CONTENT */}

        <main className="flex-1 p-8">

          {/* DASHBOARD */}

          {activeTab === "dashboard" && (

            <>

              <div className="mb-8">
                <h2 className="text-3xl font-bold text-gray-800">
                  HR Dashboard
                </h2>

                <p className="text-gray-500 mt-2">
                  Manage candidate preboarding activities.
                </p>
              </div>

              {/* SUMMARY CARDS */}

              <div className="grid grid-cols-1 md:grid-cols-4 gap-5 mb-8">

                {[
                  {
                    title: "Total Candidates",
                    value: candidates.length,
                    color: "bg-blue-600",
                  },
                  {
                    title: "Draft Candidates",
                    value: candidates.filter(c => c.status === "Draft").length,
                    color: "bg-orange-500",
                  },
                  {
                    title: "In Progress",
                    value: candidates.filter(c => c.status === "In Progress").length,
                    color: "bg-purple-600",
                  },
                  {
                    title: "Completed",
                    value: candidates.filter(c => c.status === "Completed").length,
                    color: "bg-green-600",
                  },
                ].map((card) => (

                  <div
                    key={card.title}
                    className={`${card.color} text-white rounded-xl p-6 shadow`}
                  >
                    <p className="text-sm opacity-90">
                      {card.title}
                    </p>

                    <h3 className="text-3xl font-bold mt-3">
                      {card.value}
                    </h3>

                  </div>

                ))}

              </div>

              {/* QUICK ACTIONS */}

              <div className="bg-white p-7 rounded-xl shadow-sm">

                <h3 className="text-xl font-bold text-gray-800 mb-5">
                  Quick Actions
                </h3>

                <button
                  onClick={() => {
                    setMessage("");
                    setActiveTab("create");
                  }}
                  className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700"
                >
                  + Create New Candidate
                </button>

                <button
                  onClick={() => setActiveTab("pipeline")}
                  className="ml-4 border border-blue-600 text-blue-600 px-6 py-3 rounded-lg hover:bg-blue-50"
                >
                  View Candidate Pipeline
                </button>

              </div>

            </>

          )}

          {/* CREATE CANDIDATE */}

          {activeTab === "create" && (

            <div className="max-w-4xl">

              <h2 className="text-3xl font-bold text-gray-800 mb-2">
                Create New Candidate
              </h2>

              <p className="text-gray-500 mb-7">
                Enter candidate information to create a preboarding profile.
              </p>

              <form
                onSubmit={createCandidate}
                className="bg-white rounded-xl shadow-sm p-8"
              >

                <h3 className="font-bold text-lg mb-6 border-b pb-4">
                  Candidate Basic Details
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                  {/* NAME */}

                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Candidate Name *
                    </label>

                    <input
                      name="name"
                      value={form.name}
                      onChange={handleChange}
                      placeholder="Enter candidate name"
                      className="w-full border rounded-lg p-3 focus:ring-2 focus:ring-blue-200 outline-none"
                      required
                    />
                  </div>

                  {/* MOBILE */}

                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Mobile Number *
                    </label>

                    <input
                      name="mobile"
                      type="tel"
                      value={form.mobile}
                      onChange={handleChange}
                      placeholder="Enter mobile number"
                      maxLength={10}
                      className="w-full border rounded-lg p-3 focus:ring-2 focus:ring-blue-200 outline-none"
                      required
                    />
                  </div>

                  {/* EMAIL */}

                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Email Address *
                    </label>

                    <input
                      name="email"
                      type="email"
                      value={form.email}
                      onChange={handleChange}
                      placeholder="Enter email address"
                      className="w-full border rounded-lg p-3 focus:ring-2 focus:ring-blue-200 outline-none"
                      required
                    />
                  </div>

                  {/* CLIENT */}

                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Client *
                    </label>

                    <select
                      name="client"
                      value={form.client}
                      onChange={handleChange}
                      className="w-full border rounded-lg p-3 bg-white"
                      required
                    >
                      <option value="">Select Client</option>
                      <option value="Client A">Client A</option>
                      <option value="Client B">Client B</option>
                      <option value="Client C">Client C</option>
                    </select>
                  </div>

                  {/* HIRING TYPE */}

                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Hiring Type *
                    </label>

                    <select
                      name="hiringType"
                      value={form.hiringType}
                      onChange={handleChange}
                      className="w-full border rounded-lg p-3 bg-white"
                      required
                    >
                      <option value="">Select Hiring Type</option>
                      <option value="Internal">Internal</option>
                      <option value="Client">Client</option>
                    </select>
                  </div>

                  {/* POSITION */}

                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Position *
                    </label>

                    <input
                      name="position"
                      value={form.position}
                      onChange={handleChange}
                      placeholder="Enter job position"
                      className="w-full border rounded-lg p-3 focus:ring-2 focus:ring-blue-200 outline-none"
                      required
                    />
                  </div>

                </div>

                {message && (
                  <p className="mt-5 text-sm text-red-600">
                    {message}
                  </p>
                )}

                <div className="flex gap-4 mt-8">

                  <button
                    type="submit"
                    disabled={submitting}
                    className="bg-blue-600 text-white px-7 py-3 rounded-lg hover:bg-blue-700 disabled:opacity-60"
                  >
                    {submitting ? "Creating..." : "Create Candidate & Save"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setForm({
                        name: "",
                        mobile: "",
                        email: "",
                        client: "",
                        hiringType: "",
                        position: "",
                      });
                      setMessage("");
                    }}
                    className="border px-7 py-3 rounded-lg hover:bg-gray-100"
                  >
                    Reset
                  </button>

                </div>

              </form>

            </div>

          )}

          {/* CANDIDATE PIPELINE */}

          {activeTab === "pipeline" && (

            <>

              <h2 className="text-3xl font-bold text-gray-800">
                Candidate Pipeline
              </h2>

              <p className="text-gray-500 mt-2 mb-7">
                Track candidate profiles and preboarding progress.
              </p>

              {message && (
                <div className="bg-green-50 text-green-700 p-4 rounded-lg mb-5">
                  {message}
                </div>
              )}

              <div className="bg-white rounded-xl p-6 shadow-sm">

                <div className="flex flex-wrap justify-between gap-4 mb-6">

                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search candidate ID, name or email..."
                    className="border rounded-lg px-4 py-3 w-full md:w-96"
                  />

                  <select
                    value={filterStage}
                    onChange={(e) => setFilterStage(e.target.value)}
                    className="border rounded-lg px-4 py-3"
                  >
                    <option value="All">All Stages</option>
                    <option value="Candidate Created">Candidate Created</option>
                  </select>

                  <button
                    onClick={() => {
                      setMessage("");
                      setActiveTab("create");
                    }}
                    className="bg-blue-600 text-white px-5 py-3 rounded-lg"
                  >
                    + Add Candidate
                  </button>

                </div>

                <div className="overflow-x-auto">

                  <table className="w-full text-left border-collapse">

                    <thead className="bg-slate-100">

                      <tr>
                        {[
                          "Candidate ID",
                          "Candidate Name",
                          "Client",
                          "Hiring Type",
                          "Position",
                          "Stage",
                          "Status",
                          "Created Date",
                        ].map((heading) => (
                          <th
                            key={heading}
                            className="p-4 text-sm font-semibold whitespace-nowrap"
                          >
                            {heading}
                          </th>
                        ))}
                      </tr>

                    </thead>

                    <tbody>

                      {filteredCandidates.map((candidate) => (

                        <tr
                          key={candidate.id}
                          className="border-b hover:bg-slate-50"
                        >

                          <td className="p-4 text-blue-600 font-semibold whitespace-nowrap">
                            {candidate.id}
                          </td>

                          <td className="p-4 whitespace-nowrap">
                            {candidate.name}
                          </td>

                          <td className="p-4 whitespace-nowrap">
                            {candidate.client}
                          </td>

                          <td className="p-4 whitespace-nowrap">
                            {candidate.hiringType}
                          </td>

                          <td className="p-4 whitespace-nowrap">
                            {candidate.position}
                          </td>

                          <td className="p-4 whitespace-nowrap">
                            {candidate.stage}
                          </td>

                          <td className="p-4">
                            <span className="bg-orange-100 text-orange-700 px-3 py-1 rounded-full text-xs">
                              {candidate.status}
                            </span>
                          </td>

                          <td className="p-4 whitespace-nowrap">
                            {candidate.createdAt}
                          </td>

                        </tr>

                      ))}

                      {filteredCandidates.length === 0 && (
                        <tr>
                          <td
                            colSpan={8}
                            className="text-center p-10 text-gray-400"
                          >
                            No candidates found. Create a new candidate to get started.
                          </td>
                        </tr>
                      )}

                    </tbody>

                  </table>

                </div>

              </div>

            </>

          )}

        </main>

      </div>

    </div>
  );
}