"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

interface Employment {
  company: string;
  designation: string;
  joiningDate: string;
  relievingDate: string;
  experience: string;
  ctc: string;
}

export default function PersonalInformation() {

  const router = useRouter();

  const [candidateType, setCandidateType] = useState("");

  const [hasPF, setHasPF] = useState("");

  const [personal, setPersonal] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    dob: "",
    gender: "",
    mobile: "",
    alternateMobile: "",
    email: "",
    maritalStatus: "",
    nationality: "Indian",
  });

  const [employment, setEmployment] = useState<Employment[]>([
    {
      company: "",
      designation: "",
      joiningDate: "",
      relievingDate: "",
      experience: "",
      ctc: "",
    },
  ]);

  const [pfDetails, setPfDetails] = useState({
    uan: "",
    memberId: "",
    previousEmployer: "",
  });

  const [message, setMessage] = useState("");

  // Load saved draft

  useEffect(() => {
    const saved = localStorage.getItem("candidatePersonalInfo");

    if (saved) {
      const data = JSON.parse(saved);

      setPersonal(data.personal || personal);
      setCandidateType(data.candidateType || "");
      setHasPF(data.hasPF || "");
      setEmployment(data.employment || employment);
      setPfDetails(data.pfDetails || pfDetails);
    }
  }, []);

  const handlePersonalChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    setPersonal({
      ...personal,
      [e.target.name]: e.target.value,
    });
  };

  const handleEmploymentChange = (
    index: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const updated = [...employment];

    updated[index] = {
      ...updated[index],
      [e.target.name]: e.target.value,
    };

    setEmployment(updated);
  };

  const handlePFChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setPfDetails({
      ...pfDetails,
      [e.target.name]: e.target.value,
    });
  };

  const addEmployment = () => {
    setEmployment([
      ...employment,
      {
        company: "",
        designation: "",
        joiningDate: "",
        relievingDate: "",
        experience: "",
        ctc: "",
      },
    ]);
  };

  const removeEmployment = (index: number) => {
    setEmployment(employment.filter((_, i) => i !== index));
  };

  const validateForm = () => {

    if (
      !personal.firstName ||
      !personal.lastName ||
      !personal.dob ||
      !personal.gender ||
      !personal.mobile ||
      !personal.email ||
      !personal.maritalStatus
    ) {
      return "Please complete all mandatory personal details.";
    }

    if (!/^\d{10}$/.test(personal.mobile)) {
      return "Please enter a valid 10-digit mobile number.";
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personal.email)) {
      return "Please enter a valid email address.";
    }

    if (!candidateType) {
      return "Please select Fresher or Experienced.";
    }

    if (candidateType === "Experienced") {

      if (
        employment.some(
          (item) =>
            !item.company ||
            !item.designation ||
            !item.joiningDate ||
            !item.relievingDate
        )
      ) {
        return "Please complete all mandatory employment details.";
      }

      if (hasPF === "") {
        return "Please select whether you have a PF account.";
      }

      if (
        hasPF === "Yes" &&
        (!pfDetails.uan || !pfDetails.memberId)
      ) {
        return "Please enter your UAN and PF Member ID.";
      }
    }

    return "";
  };

  const saveData = (status: "Draft" | "Submitted") => {

    if (status === "Submitted") {
      const validation = validateForm();

      if (validation) {
        setMessage(validation);
        return;
      }
    }

    const candidateData = {
      personal,
      candidateType,
      employment:
        candidateType === "Experienced" ? employment : [],
      hasPF:
        candidateType === "Experienced" ? hasPF : "Not Applicable",
      pfDetails:
        candidateType === "Experienced" && hasPF === "Yes"
          ? pfDetails
          : {},
      status,
      updatedAt: new Date().toISOString(),
    };

    localStorage.setItem(
      "candidatePersonalInfo",
      JSON.stringify(candidateData)
    );

    setMessage(
      status === "Draft"
        ? "Your information has been saved as a draft."
        : "Personal information submitted successfully!"
    );

    if (status === "Submitted") {
      setTimeout(() => {
        router.push("/candidate/dashboard");
      }, 1500);
    }
  };

  return (

    <main className="min-h-screen bg-[#081526] text-white p-5 md:p-8">

      <div className="max-w-5xl mx-auto">

        {/* HEADER */}

        <div className="bg-[#14263e] border border-slate-700 rounded-xl p-6 mb-6">

          <div className="flex justify-between items-center">

            <div>
              <h1 className="text-2xl font-bold">
                TechStar - Preboarding
              </h1>

              <p className="text-teal-400 text-xs mt-2 tracking-widest">
                CANDIDATE PORTAL
              </p>
            </div>

            <button
              onClick={() => router.push("/candidate/dashboard")}
              className="text-teal-400 text-sm"
            >
              ← Dashboard
            </button>

          </div>

        </div>

        {/* PAGE TITLE */}

        <div className="mb-7">

          <h2 className="text-3xl font-bold">
            Personal Information
          </h2>

          <p className="text-slate-400 mt-2">
            Please provide your personal and employment information.
          </p>

        </div>

        {/* PERSONAL INFORMATION */}

        <section className="bg-[#14263e] border border-slate-700 rounded-xl p-7 mb-7">

          <h3 className="text-xl font-semibold mb-6 text-teal-400">
            1. Personal Details
          </h3>

          <div className="grid md:grid-cols-2 gap-5">

            {[
              ["firstName", "First Name *"],
              ["middleName", "Middle Name"],
              ["lastName", "Last Name *"],
              ["mobile", "Mobile Number *"],
              ["alternateMobile", "Alternate Mobile"],
              ["email", "Email Address *"],
            ].map(([name, label]) => (

              <div key={name}>

                <label className="block text-sm mb-2 text-slate-300">
                  {label}
                </label>

                <input
                  name={name}
                  value={personal[name as keyof typeof personal]}
                  onChange={handlePersonalChange}
                  type={name === "email" ? "email" : "text"}
                  maxLength={
                    name === "mobile" || name === "alternateMobile"
                      ? 10
                      : undefined
                  }
                  className="w-full p-3 rounded-lg bg-[#0d1d31] border border-slate-600 text-white outline-none focus:border-teal-400"
                />

              </div>

            ))}

            <div>
              <label className="block text-sm mb-2">
                Date of Birth *
              </label>

              <input
                type="date"
                name="dob"
                value={personal.dob}
                onChange={handlePersonalChange}
                className="w-full p-3 rounded-lg bg-[#0d1d31] border border-slate-600"
              />
            </div>

            <div>
              <label className="block text-sm mb-2">
                Gender *
              </label>

              <select
                name="gender"
                value={personal.gender}
                onChange={handlePersonalChange}
                className="w-full p-3 rounded-lg bg-[#0d1d31] border border-slate-600"
              >
                <option value="">Select Gender</option>
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
                <option>Prefer not to say</option>
              </select>
            </div>

            <div>
              <label className="block text-sm mb-2">
                Marital Status *
              </label>

              <select
                name="maritalStatus"
                value={personal.maritalStatus}
                onChange={handlePersonalChange}
                className="w-full p-3 rounded-lg bg-[#0d1d31] border border-slate-600"
              >
                <option value="">Select Status</option>
                <option>Single</option>
                <option>Married</option>
                <option>Other</option>
              </select>
            </div>

            <div>
              <label className="block text-sm mb-2">
                Nationality
              </label>

              <input
                name="nationality"
                value={personal.nationality}
                onChange={handlePersonalChange}
                className="w-full p-3 rounded-lg bg-[#0d1d31] border border-slate-600"
              />
            </div>

          </div>

        </section>

        {/* EMPLOYMENT TYPE */}

        <section className="bg-[#14263e] border border-slate-700 rounded-xl p-7 mb-7">

          <h3 className="text-xl font-semibold mb-5 text-teal-400">
            2. Employment Category
          </h3>

          <p className="text-slate-300 mb-5">
            Are you a Fresher or an Experienced Candidate?
          </p>

          <div className="grid md:grid-cols-2 gap-5">

            {["Fresher", "Experienced"].map((type) => (

              <button
                key={type}
                type="button"
                onClick={() => {
                  setCandidateType(type);
                  setHasPF("");
                  setMessage("");
                }}
                className={`p-5 rounded-xl border text-left ${
                  candidateType === type
                    ? "border-teal-400 bg-teal-500/10"
                    : "border-slate-600"
                }`}
              >

                <h4 className="font-semibold text-lg">
                  {type}
                </h4>

                <p className="text-sm text-slate-400 mt-2">
                  {type === "Fresher"
                    ? "I do not have previous employment experience."
                    : "I have previous employment experience."}
                </p>

                {candidateType === type && (
                  <p className="text-teal-400 mt-3 text-sm">
                    ✓ Selected
                  </p>
                )}

              </button>

            ))}

          </div>

        </section>

        {/* EXPERIENCED CANDIDATE */}

        {candidateType === "Experienced" && (

          <>

            {/* EMPLOYMENT HISTORY */}

            <section className="bg-[#14263e] border border-slate-700 rounded-xl p-7 mb-7">

              <h3 className="text-xl font-semibold mb-6 text-teal-400">
                3. Employment History
              </h3>

              {employment.map((item, index) => (

                <div
                  key={index}
                  className="border border-slate-600 rounded-xl p-5 mb-6"
                >

                  <div className="flex justify-between mb-5">

                    <h4 className="font-semibold">
                      Previous Employment #{index + 1}
                    </h4>

                    {employment.length > 1 && (

                      <button
                        type="button"
                        onClick={() => removeEmployment(index)}
                        className="text-red-400 text-sm"
                      >
                        Remove
                      </button>

                    )}

                  </div>

                  <div className="grid md:grid-cols-2 gap-5">

                    {[
                      ["company", "Previous Company *"],
                      ["designation", "Designation *"],
                      ["joiningDate", "Date of Joining *"],
                      ["relievingDate", "Last Working Date *"],
                      ["experience", "Experience (Years)"],
                      ["ctc", "Last Drawn CTC"],
                    ].map(([name, label]) => (

                      <div key={name}>

                        <label className="block text-sm mb-2">
                          {label}
                        </label>

                        <input
                          name={name}
                          type={
                            name.includes("Date")
                              ? "date"
                              : name === "experience" || name === "ctc"
                              ? "number"
                              : "text"
                          }
                          value={item[name as keyof Employment]}
                          onChange={(e) => handleEmploymentChange(index, e)}
                          className="w-full p-3 rounded-lg bg-[#0d1d31] border border-slate-600"
                        />

                      </div>

                    ))}

                  </div>

                </div>

              ))}

              <button
                type="button"
                onClick={addEmployment}
                className="text-teal-400 border border-teal-500 px-5 py-3 rounded-lg"
              >
                + Add Previous Employment
              </button>

            </section>

            {/* PF / UAN */}

            <section className="bg-[#14263e] border border-slate-700 rounded-xl p-7 mb-7">

              <h3 className="text-xl font-semibold mb-5 text-teal-400">
                4. PF / UAN Details
              </h3>

              <p className="text-slate-300 mb-5">
                Do you have a PF Account?
              </p>

              <div className="flex gap-5 mb-6">

                {["Yes", "No"].map((option) => (

                  <button
                    key={option}
                    type="button"
                    onClick={() => setHasPF(option)}
                    className={`px-8 py-3 rounded-lg border ${
                      hasPF === option
                        ? "border-teal-400 bg-teal-500/10 text-teal-400"
                        : "border-slate-600"
                    }`}
                  >
                    {option}
                  </button>

                ))}

              </div>

              {hasPF === "Yes" && (

                <div className="grid md:grid-cols-2 gap-5">

                  {[
                    ["uan", "UAN Number *"],
                    ["memberId", "PF Member ID *"],
                    ["previousEmployer", "Previous Employer"],
                  ].map(([name, label]) => (

                    <div key={name}>

                      <label className="block text-sm mb-2">
                        {label}
                      </label>

                      <input
                        name={name}
                        value={pfDetails[name as keyof typeof pfDetails]}
                        onChange={handlePFChange}
                        className="w-full p-3 rounded-lg bg-[#0d1d31] border border-slate-600"
                      />

                    </div>

                  ))}

                </div>

              )}

              {hasPF === "No" && (

                <p className="text-teal-400 text-sm">
                  You indicated that you do not have a PF account. You can proceed without UAN details.
                </p>

              )}

            </section>

          </>

        )}

        {/* FRESHER MESSAGE */}

        {candidateType === "Fresher" && (

          <div className="bg-[#103448] border border-teal-600 rounded-xl p-6 mb-7">

            <h3 className="text-teal-400 font-semibold">
              Fresher Candidate
            </h3>

            <p className="text-slate-300 text-sm mt-2">
              Employment history and PF/UAN information are not required.
              You can proceed to Education Details.
            </p>

          </div>

        )}

        {/* MESSAGE */}

        {message && (

          <div className="bg-[#103448] border border-teal-500 rounded-lg p-4 mb-6 text-sm">
            {message}
          </div>

        )}

        {/* ACTION BUTTONS */}

        <div className="flex flex-wrap justify-between gap-4 mb-10">

          <button
            onClick={() => saveData("Draft")}
            className="border border-slate-500 px-7 py-3 rounded-lg hover:bg-slate-700"
          >
            Save as Draft
          </button>

          <button
            onClick={() => saveData("Submitted")}
            className="bg-teal-500 hover:bg-teal-600 px-8 py-3 rounded-lg font-semibold"
          >
            Save & Continue →
          </button>

        </div>

      </div>

    </main>
  );
}