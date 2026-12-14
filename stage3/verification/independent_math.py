"""Independent full-rollout audit. Reads JSON only; never imports calculate.py.
Run from any directory with Python 3. Standard library only. Rewrites math-review.json.
"""
from pathlib import Path
import csv
import hashlib
import json
import math

ROOT = Path(__file__).resolve().parents[2]
DIR = ROOT / 'stage3'
A = json.loads((DIR / 'model/assumptions.json').read_text())
OUT = json.loads((DIR / 'model/results.json').read_text())
W = json.loads((DIR / 'operations/rollout-workloads.json').read_text())
P = json.loads((DIR / 'research/rollout-pricing.json').read_text())
COUNT = 0
MAX_DIFF = 0.0
ERRORS = []


def compare(actual, expected, label):
    global COUNT, MAX_DIFF
    COUNT += 1
    if isinstance(expected, (int, float)) and not isinstance(expected, bool):
        if actual is None:
            ERRORS.append({'field': label, 'actual': actual, 'expected': expected})
            return
        d = abs(actual - expected)
        MAX_DIFF = max(MAX_DIFF, d)
        valid = math.isclose(actual, expected, rel_tol=1e-11, abs_tol=1e-5)
    else:
        valid = actual == expected
    if not valid:
        ERRORS.append({'field': label, 'actual': actual, 'expected': expected})


def labor(hours, cash=False):
    return math.fsum(value * A['role_rates'][role] * (A['role_cash_shares'][role] if cash else 1)
                     for role, value in hours.items())


def stable_payback(flows):
    """Last-negative cumulative balance, followed by linear interpolation."""
    totals = [math.fsum(flows[:i + 1]) for i in range(len(flows))]
    if totals[-1] < -1e-8:
        return None
    negatives = [i for i, value in enumerate(totals) if value < -1e-8]
    if not negatives:
        return 0
    before = negatives[-1]
    if before + 1 >= len(flows):
        return None
    return before + (-totals[before]) / flows[before + 1]


def independent(n, scenario, option, horizon, overrides=None, cash_realization=None):
    profile = A['profiles'][str(n)]
    assumptions = dict(A['scenarios'][scenario], **(overrides or {}))
    factor = assumptions['cost_factor']
    reuse = option == 'reuse'
    ai = option == 'ai'
    finish = {}
    tasks = []
    if reuse:
        for name, share in [('R1', .15), ('R2', .45), ('R3', .25), ('R4', .15)]:
            duration = profile['reuse']['weeks'] * share * assumptions['duration_factor']
            start = sum(t['weeks'] for t in tasks)
            tasks.append({'id': name, 'start_week': start, 'finish_week': start + duration,
                          'weeks': duration, 'role_hours': {r: v * share for r, v in profile['reuse']['project_role_hours'].items()}})
    else:
        for task in profile['project_tasks']:
            if task['scope'] == 'ai_increment' and not ai:
                continue
            start = max((finish[x] for x in task['depends']), default=0)
            duration = task['weeks'] * assumptions['duration_factor']
            finish[task['id']] = start + duration
            tasks.append({'id': task['id'], 'start_week': start, 'finish_week': start + duration,
                          'weeks': duration, 'role_hours': task['role_hours']})
    weeks = max(t['finish_week'] for t in tasks)
    launch = math.ceil(weeks * 12 / 52) + 1
    hours = {role: math.fsum(t['role_hours'].get(role, 0) for t in tasks) for role in A['role_rates']}
    training = n * (A['employee_training_minutes'] / 60 * A['benefit_role_rates']['employee']
                    + A['manager_share'] * A['manager_training_minutes'] / 60 * A['benefit_role_rates']['manager'])
    transition = n * A['transition_employee_minutes'] / 60 * A['benefit_role_rates']['employee']
    external = (profile['reuse']['external_upfront'] if reuse else profile['external_upfront']) * factor
    capex = (labor(hours) * factor + external + training + transition) * (1 + assumptions['contingency'])
    cash_capex = (labor(hours, True) * factor + external + (training + transition) * A['training_cash_share']) * (1 + assumptions['contingency'])
    support_hours = {}
    groups = [profile['reuse']['monthly_role_hours']] if reuse else [profile['monthly_core_role_hours'], profile['monthly_workplace_role_hours']]
    if ai:
        groups.append(profile['monthly_ai_role_hours'])
    for group in groups:
        for r, v in group.items():
            support_hours[r] = support_hours.get(r, 0) + v
    support = labor(support_hours) * factor
    cash_support = labor(support_hours, True) * factor
    cloud = math.fsum(profile['cloud_components'].values()) * (profile['reuse']['cloud_share'] if reuse else 1) * factor
    if ai:
        cloud += profile['ai_extra_cloud_monthly'] * factor
    licenses = (profile['licenses_monthly'] + (profile['reuse']['platform_license_monthly'] if reuse else 0)) * factor
    oncall = (profile['oncall_readiness'] + profile['oncall_night_premium']) * (profile['reuse']['oncall_share'] if reuse else 1) * factor
    risk = profile['expected_general_incident_loss_monthly'] * factor
    if reuse:
        annual = cash_annual = profile['reuse']['annual_external_and_major_update'] * factor
    else:
        annual = cash_annual = 0
        for event in profile['annual_events']:
            if event['scope'] == 'ai_increment' and not ai:
                continue
            # Reconstruct event value from primitive hours, rather than stored economic_cost_rub.
            annual += (labor(event['role_hours']) + event['cash_allowance_rub']) * event['scale_factor'] * factor
            cash_annual += (labor(event['role_hours'], True) + event['cash_allowance_rub']) * event['scale_factor'] * factor
    annual += training * A['annual_joiner_share']
    cash_annual += training * A['annual_joiner_share'] * A['training_cash_share']
    exit_hours = dict(profile['exit_role_hours'])
    if ai:
        for r, value in {'developer': 16, 'qa': 12, 'devops': 8, 'security': 8}.items():
            exit_hours[r] = exit_hours.get(r, 0) + value
    exit_factor = (profile['reuse']['exit_factor'] if reuse else 1) * factor
    exit_cost = (labor(exit_hours) + profile['exit_external']) * exit_factor
    cash_exit = (labor(exit_hours, True) + profile['exit_external']) * exit_factor
    minutes = {role: math.fsum(x['events_employee_year'] * x[role + '_minutes_saved_event'] for x in A['workplace_services'])
               for role in ['employee', 'hr', 'manager']}
    workplace_value = math.fsum(minutes[r] * A['benefit_role_rates'][r] / 60 for r in minutes)
    relocation_value = math.fsum((x['as_is_minutes'] - x['to_be_minutes']) * x['rate'] / 60 for x in A['process'])
    events_per_employee = math.fsum(x['events_employee_year'] for x in A['workplace_services'])
    rows = []
    for month in range(horizon + 1):
        age = month - launch + 1
        live = age >= 1
        adoption = (0 if not live else .5 if age < 4 else .8 if age < 13 else .95 if age < 25 else 1)
        em = n * adoption
        relocations = em * assumptions['relocation_case_rate'] / 12
        runs = relocations * A['agent_coverage'] if ai else 0
        benefit = ((em * workplace_value / 12 + relocations * relocation_value) * assumptions['benefit_factor']
                   + runs * A['extra_agent_minutes_saved'] * A['review_rate'] / 60)
        annual_now = annual if live and age % 12 == 0 else 0
        cash_annual_now = cash_annual if live and age % 12 == 0 else 0
        row = dict(month=month, adoption=adoption, employee_months=em, relocations=relocations,
                   workplace_operations=em * events_per_employee / 12, runs=runs,
                   benefit=benefit, cash_benefit=benefit * (A['cash_realization'] if cash_realization is None else cash_realization),
                   capex=capex if month == 0 else 0, cloud=cloud if live else 0,
                   licenses=licenses if live else 0, support=support if live else 0,
                   oncall=oncall if live else 0,
                   prelaunch=(cloud * profile['prelaunch_cloud_fraction'] + licenses) if 0 < month < launch else 0,
                   annual_cost=annual_now, general_risk=risk if live else 0,
                   model_cost=runs * A['model_run_budget'], ocr_cost=runs * 6,
                   review_cost=runs * A['review_minutes_per_run'] * A['review_rate'] / 60,
                   ai_risk=runs * A['residual_error_probability'] * A['residual_error_loss'],
                   exit_cost=exit_cost if month == horizon else 0)
        row['cost'] = math.fsum(row[k] for k in ['capex', 'cloud', 'licenses', 'support', 'oncall', 'prelaunch', 'annual_cost', 'general_risk', 'model_cost', 'ocr_cost', 'review_cost', 'ai_risk', 'exit_cost'])
        row['cash_cost'] = (cash_capex if month == 0 else row['prelaunch'] + (cloud + licenses + cash_support + oncall + risk if live else 0)
                            + cash_annual_now + row['model_cost'] + row['ocr_cost'] + row['ai_risk'] + (cash_exit if month == horizon else 0))
        row['economic_cf'] = benefit - row['cost']
        row['financial_cf'] = row['cash_benefit'] - row['cash_cost']
        row['discount_factor'] = (1 + A['discount_annual']) ** (-month / 12)
        for target, source in [('economic_pv', 'economic_cf'), ('financial_pv', 'financial_cf'), ('cost_pv', 'cost'), ('benefit_pv', 'benefit')]:
            row[target] = row[source] * row['discount_factor']
        rows.append(row)
    total = lambda key: math.fsum(row[key] for row in rows)
    breaks = sorted({t[k] for t in tasks for k in ['start_week', 'finish_week']})
    peaks = {r: max(math.fsum(t['role_hours'].get(r, 0) / (t['weeks'] * 32)
                             for t in tasks if t['start_week'] <= (left + right) / 2 < t['finish_week'])
                    for left, right in zip(breaks, breaks[1:])) for r in hours}
    capacities = profile['reuse']['capacity_fte'] if reuse else profile['capacity_fte']
    summary = dict(hours=sum(hours.values()), weeks=weeks, launch_month=launch,
                   labor_cost=labor(hours) * factor, external_upfront=external,
                   employee_training_cost=training, transition_cost=transition, capex=capex,
                   cash_capex=cash_capex, cloud_monthly=cloud, licenses_monthly=licenses,
                   support_monthly=support, oncall_monthly=oncall,
                   fixed_monthly=cloud + licenses + support + oncall + risk,
                   annual_cost=annual, exit_cost=exit_cost,
                   workplace_value_per_employee_year=workplace_value,
                   steady_annual_relocations=n * assumptions['relocation_case_rate'],
                   tco=total('cost'), cash_tco=total('cash_cost'), benefit=total('benefit'),
                   cash_benefit=total('cash_benefit'), economic_npv=total('economic_pv'),
                   financial_npv=total('financial_pv'), economic_roi=total('benefit') / total('cost') - 1,
                   economic_bcr=total('benefit_pv') / total('cost_pv'),
                   economic_payback_months=stable_payback([r['economic_cf'] for r in rows]),
                   discounted_payback_months=stable_payback([r['economic_pv'] for r in rows]),
                   financial_payback_months=stable_payback([r['financial_cf'] for r in rows]),
                   cost_per_employee_month=total('cost') / total('employee_months'),
                   cost_per_operation=total('cost') / (total('relocations') + total('workplace_operations')),
                   break_even_benefit_factor=total('cost_pv') / total('benefit_pv') * assumptions['benefit_factor'],
                   cash_realization_to_break_even=math.fsum(r['cash_cost'] * r['discount_factor'] for r in rows) / total('benefit_pv'),
                   capacity_feasible=all(peaks[r] <= capacities[r] + 1e-8 for r in peaks),
                   functional_equivalence_status='fit_gap_pending' if reuse else 'target_not_implemented')
    return summary, rows, hours, peaks, minutes, tasks, support_hours


def main():
    summaries = []
    wbs_issues = []
    compare(OUT['assumptions'], A, 'results assumptions snapshot')
    compare(A['role_rates'], W['rates_rub_per_hour'], 'resource rate source')
    compare(set(OUT['results']), set(A['profiles']), 'scale inventory')
    for n_text, profile in A['profiles'].items():
        n = int(n_text)
        for task in profile['project_tasks']:
            source_task = next(x for x in W['work_breakdown'] if x['id'] == task['id'])
            source_hours = source_task['role_hours']
            for change in W['small_scale_wbs_substitutions']:
                if n in change['scales'] and change['task_id'] == task['id']:
                    source_hours = change['replace_role_hours']
            compare(task['role_hours'], source_hours, f'{n}/WBS source/{task["id"]}')
            correct_h = sum(task['role_hours'].values())
            correct_cost = labor(task['role_hours'])
            if not math.isclose(correct_h, task['hours_total']) or not math.isclose(correct_cost, task['economic_cost_rub']):
                wbs_issues.append(dict(employees=n, task=task['id'], role_hours_total=correct_h,
                                      declared_hours=task['hours_total'], recalculated_labor=correct_cost,
                                      declared_labor=task['economic_cost_rub']))
        # Classic basket excludes both per-usage AI tariffs; AI incremental workers are separate.
        basket = P['scaled_economical_baskets'][n_text]['variants']['alb_sws_full_cloud_waf']['monthly_cost_rub_vat_included']
        for key, value in profile['cloud_components'].items():
            compare(value, basket[key], f'{n}/cloud source/{key}')
        compare('llm_api_scenario' in profile['cloud_components'], False, f'{n}/no LLM duplication')
        compare('ocr_api_scenario' in profile['cloud_components'], False, f'{n}/no OCR duplication')
        for scenario in A['scenarios']:
            compare(set(OUT['results'][n_text][scenario]), set(A['options']), f'{n}/{scenario}/option inventory')
            for option in A['options']:
                compare(set(OUT['results'][n_text][scenario][option]), {'36', '60'}, f'{n}/{scenario}/{option}/horizons')
                paired = {}
                for horizon in A['horizons_months']:
                    label = f'{n}/{scenario}/{option}/{horizon}'
                    actual = OUT['results'][n_text][scenario][option][str(horizon)]
                    expected, rows, hours, peaks, minutes, tasks, support_hours = independent(n, scenario, option, horizon)
                    for key, value in expected.items():
                        compare(actual[key], value, label + '/' + key)
                    for key, values in [('role_hours', hours), ('peak_fte', peaks), ('workplace_saved_minutes_per_employee_year', minutes), ('support_role_hours_monthly', support_hours)]:
                        for role, value in values.items():
                            compare(actual[key][role], value, label + '/' + key + '/' + role)
                    for index, task in enumerate(tasks):
                        for key in ['id', 'start_week', 'finish_week', 'weeks', 'role_hours']:
                            compare(actual['tasks'][index][key], task[key], label + '/task/' + task['id'] + '/' + key)
                    compare(len(actual['monthly']), horizon + 1, label + '/month count')
                    for month, row in enumerate(rows):
                        for key, value in row.items():
                            compare(actual['monthly'][month][key], value, label + f'/month{month}/' + key)
                    csvpath = DIR / f'model/cashflow-{n}-{scenario}-{option}-{horizon}.csv'
                    with csvpath.open() as stream:
                        csvrows = list(csv.DictReader(stream))
                    compare(len(csvrows), len(rows), label + '/CSV row count')
                    for index, row in enumerate(csvrows):
                        for key, value in rows[index].items():
                            compare(float(row[key]), value, label + f'/CSV{index}/' + key)
                    for annual_row in actual['annual']:
                        subset = [r for r in rows if (0 if r['month'] == 0 else (r['month'] - 1) // 12 + 1) == annual_row['year']]
                        for key in ['benefit', 'cost', 'cash_cost', 'economic_cf', 'financial_cf']:
                            compare(annual_row[key], math.fsum(r[key] for r in subset), label + '/annual/' + key)
                    # Thresholds are independently reapplied, including all discounted cost components.
                    threshold = expected['break_even_benefit_factor']
                    changed, *_ = independent(n, scenario, option, horizon, {'benefit_factor': threshold})
                    compare(changed['economic_npv'], 0, label + '/economic threshold')
                    changed, *_ = independent(n, scenario, option, horizon, cash_realization=expected['cash_realization_to_break_even'])
                    compare(changed['financial_npv'], 0, label + '/cash threshold')
                    summaries.append(dict(employees=n, scenario=scenario, option=option, horizon=horizon, **expected,
                                          peak_capacity_ratio=max(peaks[r] / actual['capacity_fte'][r] for r in peaks),
                                          cash_threshold_within_0_1=expected['cash_realization_to_break_even'] <= 1,
                                          annual_event_months=[r['month'] for r in rows if r['annual_cost']],
                                          expected_risk_budget=math.fsum(r['general_risk'] + r['ai_risk'] for r in rows)))
                    paired[horizon] = rows
                # Identical timeline and expense recognition before separate terminal exits.
                for month in range(36):
                    compare(paired[36][month], paired[60][month], f'{n}/{scenario}/{option}/horizon continuity/{month}')
                for key in ['benefit', 'cloud', 'annual_cost', 'adoption', 'prelaunch']:
                    compare(paired[36][36][key], paired[60][36][key], f'{n}/{scenario}/{option}/month36/{key}')
                compare(paired[36][36]['exit_cost'], paired[60][60]['exit_cost'], f'{n}/{scenario}/{option}/same exit')
    compare(stable_payback([-100, 110, -20]), None, 'payback recross')
    compare(stable_payback([-100, 110, 20]), 100 / 110, 'payback interpolation')
    compare(450 * A['scenarios']['base']['relocation_case_rate'], 67.5, '450 != 450 cases')
    hashes = {}
    for relative in ['model/assumptions.json', 'model/results.json', 'model/calculate.py',
                     'operations/rollout-workloads.json', 'research/rollout-pricing.json',
                     'verification/test_model.py', 'verification/independent_math.py']:
        hashes[relative] = hashlib.sha256((DIR / relative).read_bytes()).hexdigest()
    report = dict(scope='Full rollout: 4 scales × 3 scenarios × 3 options × 2 horizons = 72 results',
                  method='Independent JSON-only implementation; no import/exec of calculate.py; primitive WBS role hours and rates, CPM, resource overlaps, every monthly result/CSV field, aggregates, stable payback and threshold reapplication.',
                  status='pass_with_conditions' if not ERRORS else 'calculation_mismatch',
                  compared_fields=COUNT, maximum_absolute_difference=MAX_DIFF,
                  comparison_tolerance=dict(abs_tol=1e-5, rel_tol=1e-11),
                  mismatches=ERRORS, wbs_metadata_inconsistencies=wbs_issues,
                  inputs_sha256=hashes, results=summaries,
                  conditions=[
                      'All quantities, frequencies, minutes, resource hours, cash shares and capacities are hypotheses, not observed company baseline.',
                      'Upside independent-build schedules exceed declared role capacity; confirm extra staffing or reschedule before claiming feasibility.',
                      'Reuse is fit_gap_pending, with paid cloud/license/support allocations; full functional equivalence and platform entitlements require validation.',
                      'Expected incident losses enter cash_cost as probability-weighted forecast risk allowance; they are not actual or guaranteed cash payments.',
                      'cash_realization=0 implies no financial benefit or payback; resource valuation cannot be declared payroll savings.',
                      'Existing IdP/HRIS/accounting/mail and excluded qualified signatures remain conditional entitlements. Nonzero profile licensing allowances of 8000/12000/30000/50000 RUB monthly and reuse platform allocations of 10000/20000/60000/100000 are planning estimates, not verified vendor quotes.',
                      'Profile cloud_boundary explicitly states that cloud basket already includes all eight workplace services and replaces IW1; AI workers replace IA1, while per-run LLM/OCR is separate.',
                      'TCO covers incremental funded IT rollout lifecycle, not total baseline HR payroll, physical relocation/equipment/course costs or unbounded future changes.'
                  ])
    (DIR / 'verification/math-review.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({key: report[key] for key in ['scope', 'status', 'compared_fields', 'maximum_absolute_difference', 'mismatches', 'wbs_metadata_inconsistencies']}, ensure_ascii=False, indent=2))
    return report


if __name__ == '__main__':
    result = main()
    raise SystemExit(1 if result['mismatches'] else 0)
