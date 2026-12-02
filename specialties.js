/*
 * Beta sample data by specialty: a paediatrician's sample patients are children with children's problems, an
 * obstetrician's are pregnant women, a nephrologist's are on dialysis, and so on. All people are fictional and
 * every record is marked sample. Used by sample.js; specialties not listed here use the general profiles.
 */
'use strict';

/* diagnosis names for codes that are not in the visit-coding list */
const ICD = {
  'S93.401A': 'Sprain of ankle', 'K52.9': 'Noninfective gastroenteritis and colitis, unspecified', 'F32.1': 'Moderate depressive episode', 'F41.1': 'Generalised anxiety disorder',
  'Z34.90': 'Supervision of normal pregnancy', 'N92.0': 'Excessive and frequent menstruation', 'J45.909': 'Asthma, unspecified', 'H66.90': 'Otitis media, unspecified',
  'K80.20': 'Gallstones without obstruction', 'K40.90': 'Inguinal hernia', 'M17.11': 'Osteoarthritis of the knee', 'M54.50': 'Low back pain, unspecified', 'I50.9': 'Heart failure, unspecified',
  'I48.91': 'Atrial fibrillation', 'L20.9': 'Atopic dermatitis, unspecified', 'L70.0': 'Acne vulgaris', 'J32.9': 'Chronic sinusitis', 'J03.90': 'Acute tonsillitis',
  'H40.11': 'Primary open-angle glaucoma', 'H26.9': 'Cataract, unspecified', 'N18.6': 'End-stage kidney disease (on dialysis)', 'N18.30': 'Chronic kidney disease, stage 3', 'I10': 'Essential (primary) hypertension'
};

const CHILDREN = [['Jayden Charles', 'M', '2019-03-11', 'Sagicor Life'], ['Amaya Joseph', 'F', '2021-08-02', 'Self-pay'], ['Kai Mitchell', 'M', '2015-12-20', 'Guardian General'],
  ['Zuri Francis', 'F', '2017-05-14', 'Self-pay'], ['Malik Noel', 'M', '2022-10-30', 'Beacon Insurance'], ['Aaliyah Thomas', 'F', '2013-02-08', 'Sagicor Life'], ['Tyrese Andall', 'M', '2016-07-25', 'Self-pay']];

const v = (sys, dia, hr, weight, glucose = null) => ({ sys, dia, hr, weight, glucose });
const P = (conditions, allergies, meds, vit, visit) => ({ conditions, allergies, meds, vit, visit });

const SETS = {
  emergency: { match: /emergenc/i,
    profiles: [
      P([], [], [], v(122, 78, 82, 74), { reason: 'Twisted ankle playing football', code: '99213', dx: ['S93.401A'],
        note: 'S: Inverted right ankle playing football yesterday. Able to bear weight with pain. No numbness.\nO: Swelling over lateral ankle, tender over ATFL, no bony tenderness (Ottawa rules negative).\nA: Lateral ankle sprain.\nP: Rest, ice, compression, elevation. Ibuprofen with food. Crutches as needed. Return if unable to bear weight.',
        instructions: 'Rest the ankle and raise it on a pillow. Put ice wrapped in a towel on it for 20 minutes every few hours for 2 days. Take ibuprofen with food. Come back if you cannot put weight on it.', rx: ['Ibuprofen 400 mg tablets', 'One tablet three times daily with food for 5 days', '15 tablets'], lab: null }),
      P([], [['Penicillin', 'Rash', 'Moderate']], [], v(108, 68, 98, 66), { reason: 'Vomiting and diarrhoea since yesterday', code: '99214', dx: ['K52.9'],
        note: 'S: 10 episodes of watery diarrhoea and vomiting for 24 hours. Able to keep sips down. No blood.\nO: Mildly dry mouth, HR 98, BP 108/68, abdomen soft.\nA: Acute gastroenteritis with mild dehydration.\nP: Oral rehydration. Ondansetron. Electrolytes checked. Return if unable to keep fluids down.',
        instructions: 'Drink oral rehydration solution in small sips, often. Eat light food when you feel able. Come back at once if you cannot keep fluids down, feel faint, or see blood.', rx: ['Ondansetron 4 mg tablets', 'One tablet every 8 hours as needed for vomiting', '6 tablets'], lab: 'BMP',
        comment: 'Your salts and kidney function are normal, so the fluids by mouth are enough.' })],
    complaints: [['Cut to the hand from a cutlass', 'Injury'], ['Chest pain since this morning', 'Chest / breathing'], ['Fall from a ladder, wrist pain', 'Injury'], ['High fever and vomiting', 'Fever / pain / headache']],
    threads: [['Ankle still swollen', [['p', 'Doctor, my ankle is still swollen after 5 days but I can walk on it. Is that normal?', 5]]], ['Back at work?', [['p', 'Can I go back to work tomorrow after the stomach bug?', 30], ['doc', 'Yes, if you have had no vomiting or diarrhoea for 48 hours. Keep washing your hands well.', 26]]]] },
  psychiatry: { match: /psychiat/i,
    profiles: [
      P([['Moderate depressive episode', 'F32.1', '2025']], [], [['Sertraline', '50 mg', 'Once daily']], v(118, 76, 72, 70), { reason: 'Follow-up for low mood', code: '99214', dx: ['F32.1'],
        note: 'S: Mood better on sertraline for 6 weeks. Sleeping 6 hours. No thoughts of self-harm. Back at work part time.\nO: Calm, good eye contact, reactive affect.\nA: Moderate depressive episode, responding to treatment.\nP: Continue sertraline 50 mg. Weekly talking therapy. Review in 4 weeks. Crisis numbers given.',
        instructions: 'Keep taking sertraline every morning, even when you feel better. Keep your weekly counselling sessions. If you feel unsafe or have thoughts of harming yourself, call 911 or go to the nearest A&E straight away.', rx: ['Sertraline 50 mg tablets', 'One tablet each morning', '30 tablets'], lab: 'TSH',
        comment: 'Your thyroid test is normal, so it is not the cause of your low mood.' }),
      P([['Generalised anxiety disorder', 'F41.1', '2024']], [], [], v(126, 80, 88, 62), { reason: 'Worry and panic attacks', code: '99214', dx: ['F41.1'],
        note: 'S: Constant worry for months, two panic attacks at work. Poor sleep. Caffeine 4 cups a day.\nO: Anxious but engaged. No psychotic features.\nA: Generalised anxiety disorder.\nP: Start escitalopram 10 mg. Breathing exercises. Reduce caffeine. Referral to psychologist. Review 4 weeks.',
        instructions: 'Start escitalopram 10 mg once a day. It can take 2 to 4 weeks to help. Practise the slow breathing we discussed and cut down on coffee.', rx: ['Escitalopram 10 mg tablets', 'One tablet once daily', '30 tablets'], lab: 'CBC', comment: 'Your blood count is normal.' })],
    complaints: [['Low mood and poor sleep', 'Mental health / stress'], ['Panic attacks at work', 'Mental health / stress'], ['Medication review', 'Mental health / stress'], ['Worry and poor sleep getting worse', 'Mental health / stress']],
    threads: [['Side effects', [['p', 'I feel a bit sick in the mornings since starting the tablets. Should I stop?', 6]]], ['Counselling times', [['p', 'Can my counselling move to Thursdays?', 28], ['doc', 'Yes, I have asked the clinic to change it. They will call you.', 22]]]] },
  obgyn: { match: /obstet|gyn/i, women: true,
    profiles: [
      P([['Pregnancy, about 13 weeks', 'Z34.90', '2026']], [], [['Folic acid', '400 mcg', 'Once daily']], v(112, 70, 84, 64), { reason: 'First antenatal visit', code: '99214', dx: ['Z34.90'],
        note: 'S: First pregnancy, LMP about 13 weeks ago. Mild nausea. No bleeding or pain.\nO: BP 112/70, well.\nA: Intrauterine pregnancy, booking visit.\nP: Booking bloods. Dating ultrasound. Continue folic acid. Antenatal clinic every 4 weeks.',
        instructions: 'Keep taking folic acid every day. Eat small, frequent meals for the nausea. Come in straight away for bleeding, severe pain, or bad headaches.', rx: ['Folic acid 400 mcg tablets', 'One tablet daily', '90 tablets'], lab: 'CBC',
        comment: 'Your blood count is normal. We will check it again at 28 weeks.' }),
      P([['Heavy menstrual bleeding', 'N92.0', '2025']], [], [], v(118, 74, 80, 72), { reason: 'Heavy periods', code: '99213', dx: ['N92.0'],
        note: 'S: Heavy periods for a year, changing pads hourly on day 1 to 2, tired.\nO: Pale conjunctivae. Abdomen soft.\nA: Heavy menstrual bleeding, possible fibroids.\nP: Tranexamic acid during periods. Iron. Pelvic ultrasound. Blood count.',
        instructions: 'Take tranexamic acid only on heavy days of your period. Take the iron tablet daily. We have booked you a pelvic ultrasound.', rx: ['Tranexamic acid 500 mg tablets', 'Two tablets three times daily on heavy days', '24 tablets'], lab: 'CBC',
        comment: 'Your haemoglobin is a little low from the heavy periods. Keep taking the iron.' })],
    complaints: [['Antenatal check, 14 weeks', "Women's health / pregnancy"], ['Pelvic pain with heavy periods', "Women's health / pregnancy"], ['Nausea and vomiting in pregnancy', "Women's health / pregnancy"], ['Follow-up after pelvic ultrasound', "Women's health / pregnancy"]],
    threads: [['Nausea in pregnancy', [['p', 'The morning sickness is worse this week. Is there anything safe I can take?', 5]]], ['Ultrasound date', [['p', 'When is my scan?', 27], ['doc', 'It is booked at General Hospital. You can see the time under Tests & scans.', 24]]]] },
  paediatrics: { match: /paediat|pediat/i, children: true,
    profiles: [
      P([['Asthma', 'J45.909', '2022']], [['Dust mites', 'Wheeze', 'Mild']], [['Salbutamol inhaler with spacer', '100 mcg', '2 puffs as needed']], v(100, 64, 104, 22), { reason: 'Night cough and wheeze', code: '99213', dx: ['J45.909'],
        note: 'S: Mother reports night cough 3 nights a week and wheeze when running. Uses blue inhaler with spacer.\nO: Alert, playing, no distress. SpO2 98%.\nA: Asthma, partly controlled.\nP: Start low-dose beclometasone with spacer. Asthma action plan. Review 6 weeks.',
        instructions: 'Give the brown inhaler with the spacer every morning and night, even when your child is well. Use the blue inhaler for coughing or wheezing. Go to A&E if your child is too breathless to talk or feed.', rx: ['Beclometasone 50 mcg inhaler with spacer', '2 puffs twice daily', '1 inhaler'], lab: null }),
      P([], [], [], v(98, 62, 112, 16), { reason: 'Fever and ear pain', code: '99213', dx: ['H66.90'],
        note: 'S: Fever 38.6 and pulling at left ear for 2 days. Eating less. Vaccinations up to date.\nO: Febrile, left eardrum red and bulging.\nA: Acute otitis media.\nP: Amoxicillin by weight. Paracetamol for fever. Review if not better in 3 days.',
        instructions: 'Give the amoxicillin three times a day for 7 days, even when your child seems better. Give paracetamol for fever by weight. Come back if the fever lasts more than 3 days or your child becomes drowsy.', rx: ['Amoxicillin 250 mg/5 mL suspension', '5 mL three times daily for 7 days', '100 mL'], lab: 'CBC',
        comment: 'The blood count shows a mild infection, which fits an ear infection.' })],
    complaints: [['Cough and wheeze at night', 'Cough / cold / breathing'], ['Fever and ear pain', 'Fever / pain / headache'], ['Asthma review', 'Chronic condition / refill'], ['Diarrhoea for 2 days', 'Stomach / digestion']],
    threads: [['Inhaler technique', [['p', 'My son does not like the spacer mask. Any tips?', 4]]], ['School note', [['p', 'Could I have a note for school for last week?', 29], ['doc', 'Yes, I have added it to the documents in the file.', 25]]]] },
  surgery: { match: /general surg|^surg/i,
    profiles: [
      P([['Gallstones', 'K80.20', '2026']], [], [], v(130, 82, 76, 86), { reason: 'Pain under the right ribs after meals', code: '99214', dx: ['K80.20'],
        note: 'S: Episodes of right upper abdominal pain after fatty meals for 3 months, lasting 1 to 2 hours. No jaundice or fever.\nO: Mild right upper quadrant tenderness, Murphy negative.\nA: Symptomatic gallstones (ultrasound confirmed).\nP: Low-fat diet. Pain relief. Listed for laparoscopic cholecystectomy. Pre-op bloods.',
        instructions: 'Avoid fried and fatty foods. Take the pain tablets when you have an attack. Go to A&E for fever, yellow eyes, or pain lasting more than 6 hours.', rx: ['Hyoscine butylbromide 10 mg tablets', 'One to two tablets up to four times daily for pain', '20 tablets'], lab: 'CBC', comment: 'Your blood count is normal and you are fit for surgery.' }),
      P([['Inguinal hernia', 'K40.90', '2026']], [], [], v(134, 84, 70, 80), { reason: 'Lump in the right groin', code: '99213', dx: ['K40.90'],
        note: 'S: Lump in right groin for 4 months, larger when lifting. Aching. No vomiting.\nO: Reducible right inguinal hernia.\nA: Right inguinal hernia.\nP: Elective mesh repair. Avoid heavy lifting. Warning signs explained.',
        instructions: 'Avoid heavy lifting until your operation. Go to A&E at once if the lump becomes hard, very painful, or you start vomiting.', rx: ['Paracetamol 500 mg tablets', 'Two tablets up to four times daily as needed', '32 tablets'], lab: 'BMP', comment: 'Your kidney function is normal for the anaesthetic.' })],
    complaints: [['Pain under the ribs after meals', 'Stomach / digestion'], ['Lump in the groin', 'Something else'], ['Pre-operative check', 'Something else'], ['Wound check after surgery', 'Injury / sprain / wound']],
    threads: [['Before my operation', [['p', 'Do I stop eating the night before the operation?', 6]]], ['Stitches', [['p', 'When do my stitches come out?', 30], ['doc', 'In 10 days at the surgical clinic. Keep the wound dry until then.', 26]]]] },
  ortho: { match: /orthop/i,
    profiles: [
      P([['Osteoarthritis of the knee', 'M17.11', '2023']], [], [['Paracetamol', '1 g', 'Up to four times daily']], v(138, 84, 72, 92), { reason: 'Right knee pain on stairs', code: '99214', dx: ['M17.11'],
        note: 'S: Right knee pain for a year, worse on stairs, occasional locking after a twisting injury.\nO: Medial joint line tenderness, small effusion, full extension.\nA: Knee osteoarthritis, possible meniscal tear.\nP: MRI knee. Physiotherapy. Diclofenac gel. Weight loss advice.',
        instructions: 'Use the gel on the knee three times a day. Do the exercises from physiotherapy every day. We have ordered an MRI.', rx: ['Diclofenac 1% gel', 'Apply to the knee three times daily', '100 g'], lab: null }),
      P([['Low back pain', 'M54.50', '2026']], [], [], v(128, 80, 74, 84), { reason: 'Back pain after lifting', code: '99213', dx: ['M54.50'],
        note: 'S: Low back pain for 2 weeks after lifting at work. No leg weakness, no bladder or bowel change.\nO: Paraspinal tenderness, straight leg raise negative.\nA: Mechanical low back pain.\nP: Keep active. Naproxen with food. Physiotherapy. Red flags explained.',
        instructions: 'Keep moving gently, and avoid bed rest. Take naproxen with food. Go to A&E for numbness between the legs, leg weakness, or problems passing urine.', rx: ['Naproxen 500 mg tablets', 'One tablet twice daily with food for 7 days', '14 tablets'], lab: null })],
    complaints: [['Knee pain when climbing stairs', 'Injury / sprain / wound'], ['Back pain down the leg', 'Fever / pain / headache'], ['Knee locking, MRI result', 'Injury / sprain / wound'], ['Shoulder pain lifting the arm', 'Injury / sprain / wound']],
    threads: [['MRI results', [['p', 'Has my knee MRI result come back?', 5]]], ['Physiotherapy', [['p', 'How many physio sessions will I need?', 30], ['doc', 'Usually 6. The physiotherapist will tell you after the first one.', 27]]]] },
  cardio: { match: /cardio/i, older: true,
    profiles: [
      P([['Heart failure', 'I50.9', '2024'], ['Essential hypertension', 'I10', '2015']], [], [['Furosemide', '40 mg', 'Once daily'], ['Ramipril', '5 mg', 'Once daily']], v(128, 78, 82, 88), { reason: 'Swollen ankles and breathless', code: '99215', dx: ['I50.9', 'I10'],
        note: 'S: Ankle swelling and breathless on one flight of stairs. Sleeping on 2 pillows. Weight up 2 kg.\nO: Pitting oedema to mid-shin, fine crackles at both bases.\nA: Heart failure, mild fluid overload.\nP: Increase furosemide for 3 days. Daily weights. Echo. Kidney function and potassium.',
        instructions: 'Weigh yourself every morning. Take furosemide 80 mg for 3 days, then back to 40 mg. Limit salt and fluids to 1.5 litres a day. Go to A&E if you cannot breathe lying down.', rx: ['Furosemide 40 mg tablets', 'One tablet each morning (two for the next 3 days)', '30 tablets'], lab: 'BMP',
        comment: 'Your kidney function and potassium are fine on the higher water tablet dose.' }),
      P([['Atrial fibrillation', 'I48.91', '2025']], [['Aspirin', 'Stomach upset', 'Mild']], [['Bisoprolol', '5 mg', 'Once daily']], v(132, 82, 88, 79), { reason: 'Palpitations', code: '99214', dx: ['I48.91'],
        note: 'S: Fluttering in the chest on and off for 2 weeks. No fainting.\nO: Irregularly irregular pulse 88.\nA: Atrial fibrillation, rate controlled.\nP: Continue bisoprolol. Anticoagulation discussed. ECG and echo. Thyroid test.',
        instructions: 'Take bisoprolol every morning. Go to A&E at once for chest pain, fainting, sudden weakness of the face or arm, or trouble speaking.', rx: ['Bisoprolol 5 mg tablets', 'One tablet each morning', '30 tablets'], lab: 'TSH', comment: 'Your thyroid is normal, so it is not causing the irregular heartbeat.' })],
    complaints: [['Swollen ankles and short of breath', 'Chest / breathing'], ['Palpitations', 'Chest / breathing'], ['Heart failure review', 'Chronic condition / refill'], ['Chest tightness on walking', 'Chest / breathing']],
    threads: [['Weight up again', [['p', 'My weight went up 1.5 kg in two days. Should I take an extra water tablet?', 3]]], ['Echo appointment', [['p', 'What should I bring to the echo?', 31], ['doc', 'Just your list of medicines. There is no special preparation.', 27]]]] },
  derm: { match: /dermat/i,
    profiles: [
      P([['Atopic eczema', 'L20.9', '2018']], [], [['Emollient cream', '', 'Twice daily']], v(116, 72, 70, 60), { reason: 'Itchy rash on the arms', code: '99213', dx: ['L20.9'],
        note: 'S: Itchy dry patches on both inner elbows, worse in the heat. Sleep disturbed.\nO: Lichenified eczematous plaques in flexures, no infection.\nA: Atopic eczema, flare.\nP: Hydrocortisone 1% for 7 days. Emollient. Soap substitute.',
        instructions: 'Use the moisturiser at least twice a day and instead of soap. Use the steroid cream thinly on red patches for 7 days only.', rx: ['Hydrocortisone 1% cream', 'Apply thinly twice daily for 7 days', '30 g'], lab: null }),
      P([['Acne', 'L70.0', '2025']], [], [], v(114, 70, 72, 58), { reason: 'Spots on the face', code: '99213', dx: ['L70.0'],
        note: 'S: Spots on face and back for a year, some painful. Tried washes.\nO: Comedones and inflamed papules on face, a few on back, no scarring.\nA: Moderate acne.\nP: Benzoyl peroxide gel. Doxycycline 3 months. Sun protection.',
        instructions: 'Apply the gel at night to the whole area, not just the spots. Take doxycycline with water, sitting up, and use sunscreen.', rx: ['Doxycycline 100 mg capsules', 'One capsule daily with water', '30 capsules'], lab: null })],
    complaints: [['Itchy rash on the arms', 'Skin / rash'], ['Spots on the face', 'Skin / rash'], ['Eczema flaring again', 'Skin / rash'], ['Mole that has changed', 'Skin / rash']],
    threads: [['Rash photo', [['p', 'I uploaded a photo of the rash. Is it getting better?', 4]]], ['Cream', [['p', 'Can I use the cream on my face?', 29], ['doc', 'Not this one. I will prescribe a milder one for the face.', 25]]]] },
  ent: { match: /otolaryn|\bent\b|ear, nose/i,
    profiles: [
      P([['Chronic sinusitis', 'J32.9', '2024']], [], [['Saline nasal rinse', '', 'Twice daily']], v(124, 78, 72, 76), { reason: 'Blocked nose and facial pain', code: '99213', dx: ['J32.9'],
        note: 'S: Blocked nose, facial pressure and reduced smell for 4 months.\nO: Swollen nasal mucosa, no polyps seen.\nA: Chronic rhinosinusitis.\nP: Steroid nasal spray. Saline rinses. Review 8 weeks; CT sinuses if not better.',
        instructions: 'Use the nasal spray every day, pointing it slightly outwards. Rinse with salt water twice a day.', rx: ['Mometasone 50 mcg nasal spray', 'Two sprays each nostril once daily', '1 spray'], lab: null }),
      P([['Recurrent tonsillitis', 'J03.90', '2025']], [], [], v(118, 74, 92, 63), { reason: 'Sore throat, fifth time this year', code: '99213', dx: ['J03.90'],
        note: 'S: Fifth episode of tonsillitis this year. Fever, painful swallowing.\nO: Enlarged tonsils with exudate, tender neck glands.\nA: Acute tonsillitis, recurrent.\nP: Penicillin 10 days. Consider tonsillectomy.',
        instructions: 'Take the penicillin four times a day for 10 days. Drink plenty. Go to A&E if you cannot swallow saliva or open your mouth.', rx: ['Phenoxymethylpenicillin 500 mg tablets', 'One tablet four times daily for 10 days', '40 tablets'], lab: 'CBC', comment: 'The blood count shows an infection, as expected with tonsillitis.' })],
    complaints: [['Blocked nose and facial pain', 'Eye / ear / nose / throat'], ['Sore throat again', 'Eye / ear / nose / throat'], ['Ear pain and discharge', 'Eye / ear / nose / throat'], ['Hoarse voice for a month', 'Eye / ear / nose / throat']],
    threads: [['Nasal spray', [['p', 'How long until the spray works?', 5]]], ['Operation', [['p', 'Is there a waiting list for tonsil surgery?', 30], ['doc', 'About 3 months at General Hospital. I have added you to it.', 26]]]] },
  eye: { match: /ophthalm/i, older: true,
    profiles: [
      P([['Glaucoma', 'H40.11', '2022']], [], [['Timolol 0.5% eye drops', '1 drop', 'Twice daily']], v(136, 84, 70, 80), { reason: 'Eye pressure check', code: '99213', dx: ['H40.11'],
        note: 'S: Using timolol drops, occasionally misses the evening dose.\nO: Pressures 21 right, 22 left. Cup-disc ratio stable.\nA: Primary open-angle glaucoma, borderline control.\nP: Add latanoprost at night. Drop technique reviewed. Visual fields in 3 months.',
        instructions: 'Use timolol in the morning and evening and the new drop at night. Close your eye and press gently at the inner corner for a minute after each drop.', rx: ['Latanoprost 0.005% eye drops', 'One drop in each eye at night', '1 bottle'], lab: null }),
      P([['Cataract', 'H26.9', '2025'], ['Type 2 diabetes mellitus', 'E11.9', '2016']], [], [['Metformin', '500 mg', 'Twice daily']], v(140, 86, 76, 82, 8.1), { reason: 'Blurred vision', code: '99214', dx: ['H26.9', 'E11.9'],
        note: 'S: Gradually blurred vision in the right eye, glare when driving at night.\nO: Visual acuity 6/24 right, 6/9 left. Dense nuclear cataract right. Mild background diabetic changes.\nA: Right cataract. Mild diabetic retinopathy.\nP: Listed for right cataract surgery. Diabetic control with GP.',
        instructions: 'Do not drive at night until after your operation. Keep your sugar under control to protect your eyes.', rx: ['Hypromellose 0.3% eye drops', 'One drop as needed for dryness', '1 bottle'], lab: 'HBA1C', comment: 'Your A1c is a little high. Better sugar control helps protect your eyes.' })],
    complaints: [['Eye pressure check', 'Eye / ear / nose / throat'], ['Blurred vision', 'Eye / ear / nose / throat'], ['Red painful eye', 'Eye / ear / nose / throat'], ['Diabetic eye screening', 'Eye / ear / nose / throat']],
    threads: [['Eye drops', [['p', 'Do I keep the new drops in the fridge?', 4]]], ['Surgery date', [['p', 'When is my cataract operation?', 30], ['doc', 'The theatre will call you with a date in the next 2 weeks.', 26]]]] },
  neph: { match: /nephro/i, older: true,
    profiles: [
      P([['End-stage kidney disease, on haemodialysis', 'N18.6', '2023'], ['Essential hypertension', 'I10', '2010']], [], [['Calcium carbonate', '500 mg', 'With each meal'], ['Amlodipine', '10 mg', 'Once daily']], v(148, 88, 80, 71), { reason: 'Dialysis review', code: '99215', dx: ['N18.6', 'I10'],
        note: 'S: Dialysis three times a week. Some cramps at the end of sessions. Fluid gains 2 to 3 kg.\nO: BP 148/88, fistula good thrill, mild ankle oedema.\nA: End-stage kidney disease on haemodialysis, fluid overload between sessions.\nP: Fluid restriction 1 litre. Review dry weight. Phosphate binder with meals. Monthly bloods.',
        instructions: 'Keep to 1 litre of fluid a day. Take calcium carbonate with every meal. Never miss a dialysis session. Go to A&E for chest pain, severe breathlessness or weakness.', rx: ['Calcium carbonate 500 mg tablets', 'One tablet with each meal', '90 tablets'], lab: 'BMP',
        comment: 'Your potassium is slightly high. Avoid bananas and coconut water, and we will adjust your dialysis.' }),
      P([['Chronic kidney disease, stage 3', 'N18.30', '2022'], ['Type 2 diabetes mellitus', 'E11.9', '2012']], [], [['Losartan', '50 mg', 'Once daily'], ['Metformin', '500 mg', 'Once daily']], v(138, 82, 74, 84, 7.9), { reason: 'Kidney function review', code: '99214', dx: ['N18.30', 'E11.9'],
        note: 'S: No symptoms. Diabetes for 14 years.\nO: BP 138/82, no oedema.\nA: CKD stage 3 from diabetic kidney disease, stable.\nP: Continue losartan. Metformin reduced. Urine protein and kidney function in 3 months.',
        instructions: 'Keep taking losartan every day. Avoid anti-inflammatory painkillers such as ibuprofen. Keep your blood pressure under 130/80.', rx: ['Losartan 50 mg tablets', 'One tablet daily', '30 tablets'], lab: 'UA', comment: 'There is a little protein in your urine, which is why losartan is important for your kidneys.' })],
    complaints: [['Dialysis review', 'Chronic condition / refill'], ['Kidney function results', 'Chronic condition / refill'], ['Tired and itchy skin', 'Something else'], ['Swelling of the legs', 'Something else']],
    threads: [['Missed session', [['p', 'I could not get transport for Friday dialysis. Can I come Saturday?', 3]]], ['Diet', [['p', 'Which fruits are safe for my potassium?', 30], ['doc', 'Apples, pears and pineapple are lower in potassium. Avoid bananas and coconut water.', 26]]]] }
};

function forSpecialty(specialty) {
  const s = String(specialty || '');
  return Object.values(SETS).find(x => x.match.test(s)) || null;
}
/* who fits a specialty: children for paediatrics, women of child-bearing age for obstetrics, older adults for some */
function peopleFor(set, adults) {
  if (!set) return adults;
  if (set.children) return CHILDREN;
  const year = p => Number(p[2].slice(0, 4));
  if (set.women) return adults.filter(p => p[1] === 'F' && year(p) >= 1984 && year(p) <= 2004);
  if (set.older) return adults.filter(p => year(p) <= 1975);
  return adults;
}
module.exports = { SETS, ICD, forSpecialty, peopleFor };
