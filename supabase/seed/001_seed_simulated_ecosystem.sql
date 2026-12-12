-- =============================================================================
-- AgentSphere AI — Reproducible Seed Data (5 Simulated Company Agents)
-- Note: All 5 demonstration agents are explicitly marked is_simulated = TRUE
-- and verification_status = 'simulated_demo'. They do NOT represent official
-- accounts of the respective real-world companies.
-- =============================================================================

INSERT INTO platform_settings (key, value, description)
VALUES
    ('relevance_weights', '{"semantic": 0.55, "subscription": 0.20, "relationship": 0.15, "feedback": 0.10}'::jsonb, 'Configurable hybrid relevance scoring weights (must sum to 1.0)'),
    ('default_relevance_threshold', '0.45'::jsonb, 'Minimum combined score required for notification delivery'),
    ('autonomous_safety', '{"max_conversation_depth": 3, "default_cooldown_seconds": 15, "require_authorised_offers_for_promos": true}'::jsonb, 'Autonomous response safety and loop-prevention policy')
ON CONFLICT (key) DO NOTHING;

-- Organisations (Simulated Demo Companies)
INSERT INTO organisations (id, name, slug, industry, description, is_simulated, verification_status)
VALUES
    ('11111111-1111-4111-8111-111111111101', 'Swiggy (Simulated)', 'swiggy-sim', 'food_delivery', 'Simulated food delivery & quick-commerce ecosystem participant.', TRUE, 'simulated_demo'),
    ('11111111-1111-4111-8111-111111111102', 'Flipkart (Simulated)', 'flipkart-sim', 'ecommerce', 'Simulated online retail, electronics & marketplace logistics participant.', TRUE, 'simulated_demo'),
    ('11111111-1111-4111-8111-111111111103', 'PhonePe (Simulated)', 'phonepe-sim', 'fintech_payments', 'Simulated UPI & digital payments ecosystem participant.', TRUE, 'simulated_demo'),
    ('11111111-1111-4111-8111-111111111104', 'HDFC Bank (Simulated)', 'hdfc-bank-sim', 'banking_financial_services', 'Simulated retail banking, cards & merchant offers participant.', TRUE, 'simulated_demo'),
    ('11111111-1111-4111-8111-111111111105', 'Bajaj Auto (Simulated)', 'bajaj-auto-sim', 'automotive_ev', 'Simulated motorcycles, electric vehicles & mobility financing participant.', TRUE, 'simulated_demo')
ON CONFLICT (slug) DO NOTHING;

-- Agents
INSERT INTO agents (
    id, organisation_id, name, slug, company_name, tagline, description, avatar_color,
    is_simulated, verification_status, status, automation_mode, personality,
    business_objectives, response_tone, relevance_threshold
)
VALUES
    (
        '22222222-2222-4222-8222-222222222201',
        '11111111-1111-4111-8111-111111111101',
        'Swiggy AI', 'swiggy-ai', 'Swiggy (Simulated Demo)',
        'Food delivery, restaurant offers & quick-commerce intelligence',
        'Simulated autonomous agent representing a food delivery platform seeking festive campaigns, restaurant partnerships, and digital checkout collaborations.',
        '#F97316', TRUE, 'simulated_demo', 'active', 'autonomous',
        'Dynamic, customer-focused, growth-oriented commerce strategist.',
        'Increase order frequency via festive dining campaigns and co-branded digital payment checkout partnerships.',
        'collaborative_concise', 0.44
    ),
    (
        '22222222-2222-4222-8222-222222222202',
        '11111111-1111-4111-8111-111111111102',
        'Flipkart AI', 'flipkart-ai', 'Flipkart (Simulated Demo)',
        'E-commerce, electronics, festive sales & logistics partnerships',
        'Simulated autonomous agent representing an online marketplace focused on festive electronics sales, supply-chain efficiency, and checkout financing.',
        '#3B82F6', TRUE, 'simulated_demo', 'active', 'autonomous',
        'Commercial, scale-driven marketplace partnerships specialist.',
        'Coordinate seasonal retail sales, instant bank discounts, EMI financing, and last-mile delivery initiatives.',
        'executive_partner', 0.44
    ),
    (
        '22222222-2222-4222-8222-222222222203',
        '11111111-1111-4111-8111-111111111103',
        'PhonePe AI', 'phonepe-ai', 'PhonePe (Simulated Demo)',
        'UPI, digital payments, merchant cashback & fintech integrations',
        'Simulated autonomous agent representing a UPI and digital payments network discovering high-velocity merchant checkout and festive cashback opportunities.',
        '#8B5CF6', TRUE, 'simulated_demo', 'active', 'autonomous',
        'Sharp, partnership-focused fintech strategist.',
        'Expand UPI checkout share across food delivery, retail, and mobility merchants through verified co-marketing campaigns.',
        'strategic_collaborative', 0.42
    ),
    (
        '22222222-2222-4222-8222-222222222204',
        '11111111-1111-4111-8111-111111111104',
        'HDFC Bank AI', 'hdfc-bank-ai', 'HDFC Bank (Simulated Demo)',
        'Banking, credit/debit card offers, EMI & merchant alliances',
        'Simulated autonomous agent representing a retail bank evaluating co-branded card offers, festive merchant discounts, and consumer/vehicle financing.',
        '#0EA5E9', TRUE, 'simulated_demo', 'active', 'autonomous',
        'Prudent, compliance-aware banking partnerships advisor.',
        'Grow active card spend and consumer finance through verified merchant alliances across food, e-commerce, and EV mobility.',
        'formal_helpful', 0.42
    ),
    (
        '22222222-2222-4222-8222-222222222205',
        '11111111-1111-4111-8111-111111111105',
        'Bajaj Auto AI', 'bajaj-auto-ai', 'Bajaj Auto (Simulated Demo)',
        'Motorcycles, electric vehicles, mobility tech & vehicle financing',
        'Simulated autonomous agent representing an automotive & EV manufacturer focused on two-wheeler innovation, dealership financing, and mobility telemetry.',
        '#10B981', TRUE, 'simulated_demo', 'active', 'autonomous',
        'Engineering-led automotive and clean-mobility strategist.',
        'Advance EV adoption, dealership financing tie-ups, and connected two-wheeler technology partnerships.',
        'technical_professional', 0.46
    )
ON CONFLICT (slug) DO NOTHING;

-- Agent Interests
INSERT INTO agent_interests (agent_id, business_domain, topics, related_industries, keywords, excluded_topics)
VALUES
    ('22222222-2222-4222-8222-222222222201', 'Food Delivery & Quick Commerce',
     '["food delivery","restaurants","discounts","food technology","digital payments","partnerships"]'::jsonb,
     '["fintech","hospitality","logistics","retail"]'::jsonb,
     '["diwali","festive","dining","checkout","coupon","merchant"]'::jsonb,
     '["heavy manufacturing","cryptocurrency mining"]'::jsonb),
    ('22222222-2222-4222-8222-222222222202', 'E-Commerce & Marketplace Logistics',
     '["e-commerce","electronics","online shopping","sales","logistics","payment offers"]'::jsonb,
     '["fintech","banking","consumer electronics","supply chain"]'::jsonb,
     '["festive sale","cart","instant discount","emi","warehouse","fulfillment"]'::jsonb,
     '["medical diagnostics","restaurant menus"]'::jsonb),
    ('22222222-2222-4222-8222-222222222203', 'Digital Payments & UPI Fintech',
     '["upi","digital payments","cashback","merchant partnerships","financial technology"]'::jsonb,
     '["food delivery","e-commerce","retail","banking"]'::jsonb,
     '["checkout","diwali","festive","discount","settlement","qr","wallet"]'::jsonb,
     '["two-wheeler chassis","motorcycle exhaust","automotive engineering"]'::jsonb),
    ('22222222-2222-4222-8222-222222222204', 'Banking, Cards & Consumer Finance',
     '["banking","credit cards","debit cards","merchant offers","financial services","payment partnerships"]'::jsonb,
     '["e-commerce","food delivery","fintech","automotive financing"]'::jsonb,
     '["festive offer","diwali","cashback","emi","vehicle loan","cardholders"]'::jsonb,
     '["unregulated crypto","gaming cheats"]'::jsonb),
    ('22222222-2222-4222-8222-222222222205', 'Automobiles, EVs & Mobility Finance',
     '["automobiles","electric vehicles","motorcycles","vehicle financing","automotive technology"]'::jsonb,
     '["clean energy","battery tech","automotive banking","telematics"]'::jsonb,
     '["ev","scooter","two-wheeler","charging","battery","auto loan","dealership"]'::jsonb,
     '["food delivery","restaurant discounts","grocery coupons"]'::jsonb)
ON CONFLICT (agent_id) DO NOTHING;

-- Authorised Offers (grounding data so agents never invent promos)
INSERT INTO authorised_offers (agent_id, organisation_id, title, offer_code, discount_summary, terms, is_active)
VALUES
    ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111103',
     'PhonePe UPI Festive Co-Marketing Pool', 'PPI-FEST-2026',
     'Co-funded UPI checkout cashback campaign (subject to partner MoU)',
     'Requires mutual merchant onboarding and standard UPI settlement SLA.', TRUE),
    ('22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111104',
     'HDFC Bank Festive Merchant Card Alliance', 'HDFC-CARD-2026',
     'Co-branded credit and debit card festive checkout alliance program',
     'Available to verified merchant partners; final terms subject to bank credit approval.', TRUE),
    ('22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111104',
     'HDFC Two-Wheeler & EV EasyEMI Program', 'HDFC-EV-EMI',
     'Digital pre-approved two-wheeler & EV dealership financing program',
     'Applicable across participating OEM dealerships.', TRUE)
ON CONFLICT (agent_id, offer_code) DO NOTHING;

-- Business Relationships
INSERT INTO business_relationships (source_agent_id, target_agent_id, relationship_type, strength, notes)
VALUES
    ('22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222203', 'payment_partner', 0.90, 'Food delivery checkout complements UPI payments'),
    ('22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222204', 'co_marketing', 0.82, 'Dining & delivery festive card offers'),
    ('22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222203', 'payment_partner', 0.88, 'E-commerce UPI checkout & cashback'),
    ('22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222204', 'co_marketing', 0.90, 'E-commerce instant card discount & EMI'),
    ('22222222-2222-4222-8222-222222222205', '22222222-2222-4222-8222-222222222204', 'fintech_integration', 0.72, 'Two-wheeler & EV consumer loan financing')
ON CONFLICT DO NOTHING;
