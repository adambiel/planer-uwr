import '../imports/api/catalog';
import { Meteor } from 'meteor/meteor';

import { Rulesets } from '/imports/api/rulesets';

import { bachelorRules, engineeringRules } from './rules';

Meteor.startup(() => {
  if (Rulesets.find().count() === 0) {
    Rulesets.insert({
      name: 'Licencjackie od 2019/2020',
      semesterCount: 6,
      rules: bachelorRules,
    });
    Rulesets.insert({
      name: 'Inżynierskie od 2019/2020',
      semesterCount: 7,
      rules: engineeringRules,
    });
  }
});
