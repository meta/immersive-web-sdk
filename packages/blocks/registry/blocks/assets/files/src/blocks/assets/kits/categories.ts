/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The built-in scene kits: one entry per kit file (kits/<id>.ts exports a KitCatalog named after the kit).
 * This is the ONLY shared list; the coordinator adds one line per new kit file (see KITS-API.md).
 */

import type { KitCatalog } from '../kit-ctx.js';
import { stationExterior } from './stationExterior.js';
import { dentalSurgery } from './dentalSurgery.js';
import { marketStreet } from './marketStreet.js';
import { cozyWorkshop } from './cozyWorkshop.js';
import { mineTunnel } from './mineTunnel.js';
import { snowForest } from './snowForest.js';
import { canalCity } from './canalCity.js';
import { gymHall } from './gymHall.js';
import { nightMarket } from './nightMarket.js';
import { carnivalMidway } from './carnivalMidway.js';
import { fairground } from './fairground.js';
import { forge } from './forge.js';
import { garageBay } from './garageBay.js';
import { labBench } from './labBench.js';
import { alchemyLab } from './alchemyLab.js';
import { stage } from './stage.js';
import { club } from './club.js';
import { kitchenLine } from './kitchenLine.js';
import { coffeeBar } from './coffeeBar.js';
import { sushiBar } from './sushiBar.js';
import { iceCreamTruck } from './iceCreamTruck.js';
import { bar } from './bar.js';
import { bakery } from './bakery.js';
import { teaRoom } from './teaRoom.js';
import { bowlingLane } from './bowlingLane.js';
import { archeryRange } from './archeryRange.js';
import { miniGolfHole } from './miniGolfHole.js';
import { tennisCourt } from './tennisCourt.js';
import { iceRink } from './iceRink.js';
import { skiSlope } from './skiSlope.js';
import { beach } from './beach.js';
import { parkMeadow } from './parkMeadow.js';
import { gardenPlots } from './gardenPlots.js';
import { digSite } from './digSite.js';
import { museumHall } from './museumHall.js';
import { castleWall } from './castleWall.js';
import { pirateDeck } from './pirateDeck.js';
import { stationInterior } from './stationInterior.js';
import { cockpit } from './cockpit.js';
import { hauntedHouse } from './hauntedHouse.js';
import { dojo } from './dojo.js';
import { circusTent } from './circusTent.js';
import { forestCourse } from './forestCourse.js';
import { lighthouseCoast } from './lighthouseCoast.js';
import { townBlock } from './townBlock.js';
import { marsCrater } from './marsCrater.js';
import { shopFloor } from './shopFloor.js';
import { showroom } from './showroom.js';
import { barberShop } from './barberShop.js';
import { tailorShop } from './tailorShop.js';
import { factoryLine } from './factoryLine.js';
import { mailRoom } from './mailRoom.js';
import { potteryStudio } from './potteryStudio.js';
import { glassStudio } from './glassStudio.js';
import { apiary } from './apiary.js';
import { mrTabletop } from './mrTabletop.js';

export const KIT_FILES: KitCatalog[] = [stationExterior, dentalSurgery, marketStreet, cozyWorkshop, mineTunnel, snowForest, canalCity, gymHall, nightMarket, carnivalMidway, fairground, forge, garageBay, labBench, alchemyLab, stage, club, kitchenLine, coffeeBar, sushiBar, iceCreamTruck, bar, bakery, teaRoom, bowlingLane, archeryRange, miniGolfHole, tennisCourt, iceRink, skiSlope, beach, parkMeadow, gardenPlots, digSite, museumHall, castleWall, pirateDeck, stationInterior, cockpit, hauntedHouse, dojo, circusTent, forestCourse, lighthouseCoast, townBlock, marsCrater, shopFloor, showroom, barberShop, tailorShop, factoryLine, mailRoom, potteryStudio, glassStudio, apiary, mrTabletop];
