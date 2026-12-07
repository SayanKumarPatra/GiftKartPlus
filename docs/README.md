# GiftKart — Complete Developer Documentation Index

> **Project:** GiftKart — *"Har Gift Mein Ek Kahani."*  
> **Audit Type:** Read-Only Source Code, Configuration & Database Schema Audit  
> **Target Audience:** নতুন এবং বিদ্যমান Professional Developers

এই `docs/` ফোল্ডারে GiftKart প্রজেক্টের সম্পূর্ণ টেকনিক্যাল ডকুমেন্টেশন ১২টি আলাদা ফাইলে সাজানো হয়েছে। প্রতিটি তথ্য বর্তমান Source Code, `supabase/migrations/001`–`007`, Edge Function, Vercel Serverless API, এবং কনফিগারেশন ফাইল সরাসরি পরীক্ষা করে লেখা হয়েছে। কোনো অনুমানকৃত তথ্য বা গোপন কী/পাসওয়ার্ড এখানে যুক্ত করা হয়নি।

---

## Documentation Navigation

| # | Document | মূল বিষয়বস্তু (Audit Parts Covered) |
|---|---|---|
| 1 | **[PROJECT_OVERVIEW.md](./PROJECT_OVERVIEW.md)** | **Part 1 & Part 10:** GiftKart পরিচিতি, ৩টি প্যানেলের ভূমিকা, সম্পূর্ণ সিস্টেম আর্কিটেকচার, Frontend-Backend-DB ডেটা ফ্লো এবং এন্ড-টু-এন্ড **Payment & Order Workflow**। |
| 2 | **[TECH_STACK.md](./TECH_STACK.md)** | **Part 2:** বাস্তবে ব্যবহৃত সমস্ত Language, Framework, Library, Supabase Services, PWA, Hosting এবং অব্যবহৃত/Placeholder টেকনোলজির স্পষ্ট পার্থক্য। |
| 3 | **[FEATURE_DOCUMENTATION.md](./FEATURE_DOCUMENTATION.md)** | **Part 3:** Customer Website, Admin Panel এবং Delivery Portal-এর প্রতিটি ফিচারের কাজের বিবরণ ও সংশ্লিষ্ট Source Code ফাইল। |
| 4 | **[DATABASE_DOCUMENTATION.md](./DATABASE_DOCUMENTATION.md)** | **Part 4:** ২৫টি PostgreSQL টেবিল, কলাম ও ডেটা টাইপ, PK/FK সম্পর্ক, ইনডেক্স, RLS পলিসি, ট্রিগার, ২০+ RPC ফাংশন, Realtime পাবলিকেশন ও ২টি Storage বাকেট। |
| 5 | **[API_BACKEND_DOCUMENTATION.md](./API_BACKEND_DOCUMENTATION.md)** | **Part 5:** Supabase কোয়েরি ও RPC, `giftkart-telegram-notify` Edge Function, Vercel `/api/location/*` API, Express `server.ts` ফলব্যাক, Auth/Storage/Realtime ফ্লো ও Error Handling। |
| 6 | **[PROJECT_FILE_STRUCTURE.md](./PROJECT_FILE_STRUCTURE.md)** | **Part 6:** রুট থেকে `src/`, `api/`, `public/`, `supabase/` পর্যন্ত সম্পূর্ণ ফোল্ডার ও ফাইল স্ট্রাকচার এবং প্রতিটি গুরুত্বপূর্ণ ফাইলের কাজ। |
| 7 | **[ROUTES_DOCUMENTATION.md](./ROUTES_DOCUMENTATION.md)** | **Part 7:** Customer, Admin, Delivery Portal এবং API-এর সমস্ত বাস্তব রুটের ম্যাপ (উদ্দেশ্য, ব্যবহারকারী, Auth Requirement ও কম্পোনেন্ট)। |
| 8 | **[SECURITY_DOCUMENTATION.md](./SECURITY_DOCUMENTATION.md)** | **Part 8 & Part 14:** Customer/Admin Auth, Delivery PIN ও 4-লেয়ার Exclusivity Lock, RLS, Storage অ্যাক্সেস, Environment Variable রেফারেন্স (নাম মাত্র) এবং **Developer Safety Rules**। |
| 9 | **[PERFORMANCE_REPORT.md](./PERFORMANCE_REPORT.md)** | **Part 9:** STEP 1 থেকে STEP 4 পর্যন্ত DB Query, Pagination, SWR Cache, Realtime Scoping, Panel Isolation, Bundle Splitting, Lazy Loading, Image Optimization এবং Before/After রিপোর্ট। |
| 10 | **[DEVELOPER_ONBOARDING.md](./DEVELOPER_ONBOARDING.md)** | **Part 13 & Part 14:** নতুন ডেভেলপারের জন্য ১০-ধাপের সেটআপ, মাইগ্রেশন, লোকাল ডেভ, টেস্টিং, ডিপ্লয়মেন্ট, ট্রাবলশুটিং এবং **Developer Safety Rules**। |
| 11 | **[DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md)** | **Part 12:** Short-term, Medium-term এবং Long-term রোডম্যাপ (Priority, Dependency, Risk ও Complexity সহ)। |
| 12 | **[KNOWN_ISSUES_AND_PENDING_WORK.md](./KNOWN_ISSUES_AND_PENDING_WORK.md)** | **Part 11:** Completed, Partially Completed, Not Implemented ফিচারের স্ট্যাটাস টেবিল, যাচাইকৃত বাগ, টেকনিক্যাল লিমিটেশন ও পেন্ডিং ক্লিনআপ। |

---

## Recommended Reading Order for New Developers

1. প্রথমে **[PROJECT_OVERVIEW.md](./PROJECT_OVERVIEW.md)** ও **[TECH_STACK.md](./TECH_STACK.md)** পড়ে প্রজেক্টের বড় ছবি ও আর্কিটেকচার বুঝুন।
2. কাজ শুরু করার আগে অবশ্যই **[DEVELOPER_ONBOARDING.md](./DEVELOPER_ONBOARDING.md)** এবং **[SECURITY_DOCUMENTATION.md](./SECURITY_DOCUMENTATION.md)**-এর **Developer Safety Rules** পড়ুন।
3. ডাটাবেস বা API নিয়ে কাজ করার আগে **[DATABASE_DOCUMENTATION.md](./DATABASE_DOCUMENTATION.md)** ও **[API_BACKEND_DOCUMENTATION.md](./API_BACKEND_DOCUMENTATION.md)** দেখুন।
4. কোন কাজ বাকি আছে বা কী সতর্কতা প্রয়োজন তা জানতে **[KNOWN_ISSUES_AND_PENDING_WORK.md](./KNOWN_ISSUES_AND_PENDING_WORK.md)** ও **[DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md)** অনুসরণ করুন।
